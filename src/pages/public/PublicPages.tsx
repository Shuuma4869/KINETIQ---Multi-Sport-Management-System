import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import {
  formatDisplayDate,
  formatDisplayTime,
  formatVnd,
  getVnDateKey,
  parseMs,
} from '../../domains/shared/time';
import { TrialForm } from '../../features/trial-registration/TrialForm';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { FilterBar, SelectField } from '../../shared/ui/Controls';
import { CommercialPhotoHero, EditorialSplitHero, MinimalPageHeader } from '../../shared/ui/Hero';
import { MediaFrame } from '../../shared/ui/MediaFrame';
import {
  Button,
  EmptyState,
  Pagination,
  SearchField,
  Surface,
  Tabs,
} from '../../shared/ui/Primitives';
import { TrainerAvatar } from '../../shared/ui/TrainerAvatar';
import { FacilitySpatialViewer } from '../../widgets/facility-viewer/FacilitySpatialViewer';

const DIFFICULTY_LABELS: Record<string, { vi: string; en: string }> = {
  ALL_LEVELS: { vi: 'Mọi trình độ', en: 'All Levels' },
  BEGINNER: { vi: 'Cơ bản', en: 'Beginner' },
  INTERMEDIATE: { vi: 'Trung cấp', en: 'Intermediate' },
  ADVANCED: { vi: 'Nâng cao', en: 'Advanced' },
};

const FAQ_CAT_LABELS: Record<string, { vi: string; en: string }> = {
  BOOKING: { vi: 'Đặt chỗ & Check-in', en: 'Booking & Check-in' },
  MEMBERSHIP: { vi: 'Gói & Bảo lưu', en: 'Membership & Freeze' },
  EQUIPMENT: { vi: 'Thiết bị & Pilates', en: 'Equipment & Pilates' },
  BILLING: { vi: 'Thanh toán & Hoàn tiền', en: 'Billing & Refunds' },
};

// ---------------------------------------------------------------------------
// 1. ABOUT PAGE
// ---------------------------------------------------------------------------
export const AboutPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();

  return (
    <div className="bg-[#F7F8FA]">
      <CommercialPhotoHero
        assetKey="hero"
        locale={locale}
        compact
        kicker={locale === 'vi' ? 'VỀ KINETIQ SOLAR VELOCITY' : 'ABOUT KINETIQ'}
        title={
          locale === 'vi'
            ? 'Tổ hợp thể thao đa bộ môn thiết kế cho hiệu suất bền vững.'
            : 'A multi-discipline athletic complex built for sustained performance.'
        }
        subtitle={
          locale === 'vi'
            ? 'KINETIQ hợp nhất Gym sức mạnh, Yoga, Pilates Reformer, Shuffle Dance, PT, Lounge Protein Bar & khu Locker / Sauna trong không gian ~1.180 m².'
            : 'KINETIQ unites Strength Gym, Yoga, Pilates Reformer, Shuffle Dance, PT, Lounge Protein Bar & Locker / Sauna inside an ~1,180 m² flagship facility.'
        }
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đăng ký tập thử' : 'Book Free Trial'}
          </Button>
        }
      />

      <div className="kinetiq-container-editorial py-12 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 rounded-[16px] overflow-hidden border border-[#E2E4E8] h-[360px]">
            <MediaFrame assetKey="pt" locale={locale} className="w-full h-full" />
          </div>
          <div className="lg:col-span-6 space-y-5">
            <h2 className="font-display font-bold text-2xl text-[#17181C]">
              {locale === 'vi' ? 'Năm phân khu — Trải nghiệm đồng nhất' : 'Five zones — One connected club'}
            </h2>
            <p className="text-sm text-[#686D76] leading-relaxed">
              {locale === 'vi'
                ? 'Mỗi lượt đặt chỗ tại KINETIQ luôn hiển thị rõ gói áp dụng, lịch sử lượt tập minh bạch, huấn luyện viên phụ trách và tình trạng thiết bị sẵn sàng trước khi bạn đến studio.'
                : 'Every booking clearly links your active membership benefits, remaining sessions, assigned coach, and verified studio equipment readiness before arrival.'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2 border-t border-[#E2E4E8]">
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-[#17181C]">5</p>
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Bộ môn chuyên sâu' : 'Core disciplines'}</p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-[#17181C]">{db.equipment.length}</p>
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Thiết bị định danh' : 'Tracked equipment'}</p>
              </div>
              <div>
                <p className="font-mono-tabular text-2xl font-bold text-[#17181C]">{db.trainers.length}</p>
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Huấn luyện viên' : 'Certified coaches'}</p>
              </div>
            </div>
            <div className="pt-4 border-t border-[#E2E4E8] flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <p className="text-xs uppercase tracking-[0.14em] text-[#686D76] font-semibold">
                  {locale === 'vi' ? 'Tác giả & Phát triển · Author & Developer' : 'Project Author & Developer'}
                </p>
                <p className="font-semibold text-[#17181C] mt-0.5">
                  Nguyen Trong Tuan (Nguyễn Trọng Tuấn)
                </p>
              </div>
              <a
                href="https://github.com/Shuuma4869"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#17181C] text-[#FFD43B] hover:bg-[#25272C] transition-colors"
              >
                github.com/Shuuma4869
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. DISCIPLINES CATALOG & DETAIL
// ---------------------------------------------------------------------------
export const DisciplinesPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();

  return (
    <div className="bg-[#F7F8FA]">
      <EditorialSplitHero
        assetKey="gym"
        locale={locale}
        kicker={locale === 'vi' ? 'DANH MỤC BỘ MÔN' : 'DISCIPLINE DIRECTORY'}
        title={locale === 'vi' ? 'Năm bộ môn — Ba hình thức tập luyện.' : 'Five disciplines — Three ways to train.'}
        subtitle={
          locale === 'vi'
            ? 'Từ khu tập Gym tự do, lớp nhóm studio chuẩn xác theo máy đến buổi huấn luyện cá nhân 1-1 chuyên biệt.'
            : 'From open-access strength floors and equipment-matched group classes to private 1-on-1 personal training.'
        }
      />

      <div className="kinetiq-container-editorial py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {db.disciplines.map((disc) => {
          const services = db.services.filter((s) => s.disciplineId === disc.id);
          return (
            <Surface key={disc.id} className="overflow-hidden flex flex-col">
              <MediaFrame assetKey={disc.assetKey} locale={locale} className="h-52 w-full" />
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#686D76]">
                    <span>
                      {disc.supportedModes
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
                    <span>
                      {DIFFICULTY_LABELS[disc.defaultDifficulty]?.[locale] ?? disc.defaultDifficulty}
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-xl text-[#17181C]">
                    {locale === 'vi' ? disc.nameVi : disc.nameEn}
                  </h2>
                  <p className="text-xs font-medium text-[#17181C]">
                    {locale === 'vi' ? disc.taglineVi : disc.taglineEn}
                  </p>
                  <p className="text-xs text-[#686D76] leading-relaxed">
                    {locale === 'vi' ? disc.descriptionVi : disc.descriptionEn}
                  </p>
                </div>
                <div className="pt-3 border-t border-[#E9EAEE] flex items-center justify-between">
                  <span className="font-mono-tabular text-xs text-[#686D76]">
                    {services.length} {locale === 'vi' ? 'dịch vụ' : 'services'}
                  </span>
                  <Link
                    to={`/disciplines/${disc.slug}`}
                    className="text-xs font-semibold text-[#17181C] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{locale === 'vi' ? 'Xem chi tiết' : 'Explore'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </Surface>
          );
        })}
      </div>
    </div>
  );
};

export const DisciplineDetailPage: React.FC = () => {
  const { slug } = useParams();
  const locale = useLocale();
  const navigate = useNavigate();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();

  const disc = db.disciplines.find((d) => d.slug === slug) ?? db.disciplines[0];
  const services = db.services.filter((s) => s.disciplineId === disc.id);
  const coaches = db.trainers.filter((t) => t.qualifiedDisciplineIds.includes(disc.id));
  const upcoming = db.sessions
    .filter(
      (s) =>
        s.disciplineId === disc.id &&
        s.status === 'PUBLISHED' &&
        parseMs(s.startTime) > parseMs(db.demoClockIso),
    )
    .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
    .slice(0, 5);

  return (
    <div className="bg-[#F7F8FA]">
      <CommercialPhotoHero
        assetKey={disc.assetKey}
        locale={locale}
        compact
        kicker={disc.supportedModes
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
        title={locale === 'vi' ? disc.nameVi : disc.nameEn}
        subtitle={locale === 'vi' ? disc.descriptionVi : disc.descriptionEn}
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đăng ký tập thử bộ môn này' : 'Try this discipline'}
          </Button>
        }
      />

      <div className="kinetiq-container-editorial py-12 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 rounded-[14px] overflow-hidden border border-[#E2E4E8] h-[320px]">
            <MediaFrame assetKey={disc.assetKey} locale={locale} className="w-full h-full" />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display font-bold text-xl text-[#17181C]">
              {locale === 'vi' ? 'Dịch vụ & Thời lượng chuẩn' : 'Services & Standard Protocols'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {services.map((srv) => (
                <Surface key={srv.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#686D76]">
                    <span>{srv.code}</span>
                    <span>
                      {srv.durationMinutes} {locale === 'vi' ? 'phút' : 'min'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#17181C]">
                    {locale === 'vi' ? srv.nameVi : srv.nameEn}
                  </p>
                  <p className="text-xs text-[#686D76]">
                    {locale === 'vi' ? srv.descriptionVi : srv.descriptionEn}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[#17181C] pt-1">
                    {locale === 'vi' ? 'Sức chứa chuẩn' : 'Default cap'}: {srv.defaultCapacity} ·{' '}
                    {locale === 'vi' ? 'Dọn phòng' : 'Buffer'}: {srv.cleaningBufferMinutes}{' '}
                    {locale === 'vi' ? 'phút' : 'min'}
                  </p>
                </Surface>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <h3 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Lịch lớp sắp tới' : 'Upcoming Sessions'}
            </h3>
            {upcoming.length === 0 ? (
              <EmptyState
                title={
                  locale === 'vi'
                    ? `Mở cửa tập tự do hằng ngày ${db.settings.openHour}–${db.settings.closeHour}`
                    : `Open daily ${db.settings.openHour}–${db.settings.closeHour}`
                }
                description={locale === 'vi' ? 'Vui lòng đặt lịch PT 1-1 trong Cổng Hội viên.' : 'Book 1-on-1 PT appointments inside the Member Portal.'}
              />
            ) : (
              <Surface className="divide-y divide-[#E9EAEE]">
                {upcoming.map((s) => {
                  const cap = computeEffectiveSessionCapacity(db, s);
                  const trainer = db.trainers.find((t) => t.id === s.trainerId);
                  return (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[#17181C]">
                          {locale === 'vi' ? s.titleVi : s.titleEn}
                        </p>
                        <p className="text-xs text-[#686D76] font-mono-tabular">
                          {formatDisplayDate(s.startTime, locale)} · {formatDisplayTime(s.startTime)}–
                          {formatDisplayTime(s.endTime)} · {trainer?.fullName}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                          {cap.confirmedBookings}/{cap.effectiveCapacity}
                        </span>
                        <Button
                          size="sm"
                          variant="solar"
                          onClick={() =>
                            navigate(
                              currentAccount?.role === 'MEMBER'
                                ? `/member/classes/${s.id}`
                                : currentAccount?.role === 'MANAGER'
                                  ? `/management/sessions/${s.id}`
                                  : currentAccount?.role === 'TRAINER'
                                    ? `/trainer/classes/${s.id}`
                                    : `/login?next=${encodeURIComponent(`/member/classes/${s.id}`)}`,
                            )
                          }
                        >
                          {locale === 'vi' ? 'Đặt chỗ' : 'Reserve'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </Surface>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Huấn luyện viên chứng nhận' : 'Certified Coaches'}
            </h3>
            <div className="space-y-3">
              {coaches.slice(0, 4).map((c) => (
                <Link
                  key={c.id}
                  to={`/trainers/${c.id}`}
                  className="p-3.5 bg-white border border-[#E2E4E8] rounded-[12px] flex items-center gap-3 hover:border-[#17181C] transition-colors"
                >
                  <TrainerAvatar fullName={c.fullName} avatarCode={c.avatarCode} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#17181C] truncate">{c.fullName}</p>
                    <p className="text-xs text-[#686D76] truncate">
                      {c.yearsExperience} {locale === 'vi' ? 'năm kinh nghiệm' : 'yrs exp'} · {c.certifications[0]}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. TIMETABLE & CLASSES DIRECTORY
// ---------------------------------------------------------------------------
export const TimetablePage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();

  const [search, setSearch] = useState('');
  const [discFilter, setDiscFilter] = useState<string>('ALL');
  const [trainerFilter, setTrainerFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [onlyOpenSpots, setOnlyOpenSpots] = useState<boolean>(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const nowMs = parseMs(db.demoClockIso);

  const upcomingGroupSessions = useMemo(() => {
    return db.sessions
      .filter((s) => s.status === 'PUBLISHED' && s.deliveryMode === 'GROUP_CLASS' && parseMs(s.startTime) > nowMs)
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [db.sessions, nowMs]);

  const dateKeys = useMemo(() => {
    const set = new Set<string>();
    upcomingGroupSessions.forEach((s) => set.add(getVnDateKey(s.startTime)));
    return Array.from(set);
  }, [upcomingGroupSessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return upcomingGroupSessions.filter((s) => {
      if (discFilter !== 'ALL' && s.disciplineId !== discFilter) return false;
      if (trainerFilter !== 'ALL' && s.trainerId !== trainerFilter) return false;
      if (dateFilter !== 'ALL' && getVnDateKey(s.startTime) !== dateFilter) return false;
      if (onlyOpenSpots) {
        const cap = computeEffectiveSessionCapacity(db, s);
        if (cap.remainingSpots <= 0) return false;
      }
      if (q) {
        const tr = db.trainers.find((t) => t.id === s.trainerId);
        if (
          !s.titleVi.toLowerCase().includes(q) &&
          !s.titleEn.toLowerCase().includes(q) &&
          !(tr?.fullName.toLowerCase().includes(q) ?? false)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [upcomingGroupSessions, discFilter, trainerFilter, dateFilter, onlyOpenSpots, search, db]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="bg-[#F7F8FA]">
      <CommercialPhotoHero
        assetKey="timetableHero"
        locale={locale}
        compact
        kicker={locale === 'vi' ? 'LỊCH TẬP STUDIO HÀNG NGÀY' : 'DAILY STUDIO TIMETABLE'}
        title={locale === 'vi' ? 'Tìm nhịp tập luyện của riêng bạn.' : 'Find your training rhythm.'}
        subtitle={
          locale === 'vi'
            ? `Khám phá ${upcomingGroupSessions.length} buổi học sắp tới cùng đội ngũ HLV chuyên môn và sức chứa thực tế tại từng phòng studio.`
            : `Browse ${upcomingGroupSessions.length} upcoming classes with live coach assignments and real-time studio station capacity.`
        }
        cta={
          <Button variant="solar" onClick={() => navigate(currentAccount ? '/member/explore' : '/trial')}>
            {currentAccount
              ? locale === 'vi'
                ? 'Đặt lịch trong Cổng Hội viên'
                : 'Book in Member Portal'
              : locale === 'vi'
                ? 'Đăng ký tập thử miễn phí'
                : 'Book Free Trial'}
          </Button>
        }
      />

      <div className="kinetiq-container-editorial py-10 space-y-6">
        <FilterBar
          activeFilterCount={
            (search.trim() ? 1 : 0) +
            (discFilter !== 'ALL' ? 1 : 0) +
            (dateFilter !== 'ALL' ? 1 : 0) +
            (trainerFilter !== 'ALL' ? 1 : 0) +
            (onlyOpenSpots ? 1 : 0)
          }
          onResetFilters={() => {
            setSearch('');
            setDiscFilter('ALL');
            setTrainerFilter('ALL');
            setDateFilter('ALL');
            setOnlyOpenSpots(false);
            setPage(1);
          }}
          resetLabel={locale === 'vi' ? 'Xóa bộ lọc' : 'Reset'}
          resultText={`${filtered.length} ${locale === 'vi' ? 'buổi phù hợp' : 'sessions matched'}`}
          rightSlot={
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17181C] cursor-pointer px-3 h-10 rounded-[10px] border border-[#E2E4E8] bg-[#F7F8FA] hover:bg-[#F0F1F3]">
              <input
                type="checkbox"
                checked={onlyOpenSpots}
                onChange={(e) => {
                  setOnlyOpenSpots(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#17181C]"
              />
              <span>{locale === 'vi' ? 'Chỉ còn chỗ' : 'Open spots only'}</span>
            </label>
          }
        >
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm lớp hoặc HLV...' : 'Search class or coach...'}
            className="w-full sm:w-56"
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Bộ môn' : 'Discipline'}
            value={discFilter}
            onChange={(v) => {
              setDiscFilter(v);
              setPage(1);
            }}
            className="w-full sm:w-44"
            options={[
              { value: 'ALL', label: locale === 'vi' ? 'Tất cả bộ môn' : 'All disciplines' },
              ...db.disciplines
                .filter((d) => d.isActive && d.supportedModes.includes('GROUP_CLASS'))
                .map((d) => ({
                  value: d.id,
                  label: locale === 'vi' ? d.nameVi : d.nameEn,
                })),
            ]}
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Ngày tập' : 'Date'}
            value={dateFilter}
            onChange={(v) => {
              setDateFilter(v);
              setPage(1);
            }}
            className="w-full sm:w-44"
            options={[
              {
                value: 'ALL',
                label: locale === 'vi' ? `Tất cả ngày (${dateKeys.length})` : `All dates (${dateKeys.length})`,
              },
              ...dateKeys.map((dk) => ({ value: dk, label: dk })),
            ]}
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Huấn luyện viên' : 'Trainer'}
            value={trainerFilter}
            onChange={(v) => {
              setTrainerFilter(v);
              setPage(1);
            }}
            searchable
            className="w-full sm:w-52"
            options={[
              {
                value: 'ALL',
                label: locale === 'vi' ? `Tất cả HLV (${db.trainers.length})` : `All coaches (${db.trainers.length})`,
              },
              ...db.trainers.map((t) => ({ value: t.id, label: t.fullName })),
            ]}
          />
        </FilterBar>

        {paged.length === 0 ? (
          <EmptyState
            title={locale === 'vi' ? 'Không tìm thấy lớp phù hợp' : 'No matching classes found'}
            description={locale === 'vi' ? 'Hãy thử thay đổi ngày hoặc bỏ lọc chỉ còn chỗ.' : 'Try changing date or availability filter.'}
          />
        ) : (
          <Surface className="divide-y divide-[#E9EAEE]">
            {paged.map((ses) => {
              const disc = db.disciplines.find((d) => d.id === ses.disciplineId);
              const area = db.areas.find((a) => a.id === ses.areaId);
              const trainer = db.trainers.find((t) => t.id === ses.trainerId);
              const cap = computeEffectiveSessionCapacity(db, ses);

              return (
                <div
                  key={ses.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#F7F8FA] transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-24 shrink-0">
                      <p className="font-mono-tabular text-sm font-bold text-[#17181C]">
                        {formatDisplayTime(ses.startTime)}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {formatDisplayDate(ses.startTime, locale)}
                      </p>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-[#686D76]">
                        <span>{locale === 'vi' ? disc?.nameVi : disc?.nameEn}</span>
                        <span>·</span>
                        <span>{locale === 'vi' ? area?.nameVi : area?.nameEn}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#17181C]">
                        {locale === 'vi' ? ses.titleVi : ses.titleEn}
                      </h3>
                      <p className="text-xs text-[#686D76]">
                        {locale === 'vi' ? 'HLV:' : 'Coach:'} {trainer?.fullName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                    <div className="text-right">
                      <p className="font-mono-tabular text-sm font-bold text-[#17181C]">
                        {cap.confirmedBookings}/{cap.effectiveCapacity}
                      </p>
                      <p className="text-[11px] text-[#686D76]">
                        {cap.remainingSpots > 0
                          ? locale === 'vi'
                            ? `Còn ${cap.remainingSpots} chỗ`
                            : `${cap.remainingSpots} left`
                          : locale === 'vi'
                            ? 'Đã đầy · Chờ'
                            : 'Full · Waitlist'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={cap.remainingSpots > 0 ? 'solar' : 'outline'}
                      onClick={() =>
                        navigate(
                          currentAccount?.role === 'MEMBER'
                            ? `/member/classes/${ses.id}`
                            : `/login?next=${encodeURIComponent(`/member/classes/${ses.id}`)}`,
                        )
                      }
                    >
                      {cap.remainingSpots > 0
                        ? locale === 'vi'
                          ? 'Giữ chỗ'
                          : 'Reserve'
                        : locale === 'vi'
                          ? 'Hàng chờ'
                          : 'Waitlist'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </Surface>
        )}

        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={pageSize}
          pageSizeOptions={[12, 24, 48]}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. TRAINERS DIRECTORY & DETAIL
// ---------------------------------------------------------------------------
export const TrainersPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [discFilter, setDiscFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const trainers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.trainers.filter((t) => {
      if (discFilter !== 'ALL' && !t.qualifiedDisciplineIds.includes(discFilter)) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.certifications.some((c) => c.toLowerCase().includes(q)) ||
        t.specialtiesVi.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [db.trainers, discFilter, search]);

  const totalPages = Math.max(1, Math.ceil(trainers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = trainers.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="bg-[#F7F8FA]">
      <EditorialSplitHero
        assetKey="trainersHero"
        locale={locale}
        kicker={locale === 'vi' ? 'ĐỘI NGŨ CHUYÊN GIA' : 'COACHING ROSTER'}
        title={
          locale === 'vi'
            ? 'Đồng hành bởi những huấn luyện viên tận tâm.'
            : 'Guided by certified multi-discipline coaches.'
        }
        subtitle={
          locale === 'vi'
            ? `${db.trainers.length} huấn luyện viên được đào tạo chuyên sâu về Strength, Yoga, Pilates Reformer và Shuffle Dance, theo sát kỹ thuật ở từng buổi tập.`
            : `${db.trainers.length} specialists certified across Strength, Yoga, Pilates Reformer, and Dance, committed to safe progression every session.`
        }
        metrics={[
          { value: String(db.trainers.length), label: locale === 'vi' ? 'Huấn luyện viên' : 'Certified coaches' },
          { value: '5', label: locale === 'vi' ? 'Bộ môn chuyên sâu' : 'Core disciplines' },
          { value: '1-1', label: locale === 'vi' ? 'Kèm riêng theo lịch' : 'Private PT sessions' },
        ]}
      />

      <div className="kinetiq-container-editorial py-10 space-y-6">
        <Surface className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setDiscFilter('ALL');
                setPage(1);
              }}
              className={`h-9 px-3.5 rounded-[10px] text-xs font-medium border cursor-pointer ${
                discFilter === 'ALL'
                  ? 'bg-[#17181C] text-white border-[#17181C]'
                  : 'bg-white text-[#17181C] border-[#E2E4E8]'
              }`}
            >
              {locale === 'vi' ? 'Tất cả' : 'All'} ({db.trainers.length})
            </button>
            {db.disciplines.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setDiscFilter(d.id);
                  setPage(1);
                }}
                className={`h-9 px-3.5 rounded-[10px] text-xs font-medium border cursor-pointer ${
                  discFilter === d.id
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8]'
                }`}
              >
                {locale === 'vi' ? d.nameVi : d.nameEn}
              </button>
            ))}
          </div>
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm HLV, chứng chỉ, chuyên môn...' : 'Search coach or certification...'}
            className="w-full sm:w-72"
          />
        </Surface>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {paged.map((t) => (
            <Surface key={t.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start gap-3.5">
                  <TrainerAvatar fullName={t.fullName} avatarCode={t.avatarCode} size="md" />
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[#17181C] truncate">{t.fullName}</h2>
                    <p className="font-mono-tabular text-xs text-[#686D76]">
                      {t.yearsExperience} {locale === 'vi' ? 'năm KN' : 'yrs exp'} · ★ {t.ratingDemo.toFixed(1)}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#686D76] line-clamp-2">
                  {locale === 'vi' ? t.bioVi : t.bioEn}
                </p>
                <p className="text-[11px] font-mono-tabular text-[#17181C]">
                  {(locale === 'vi' ? t.specialtiesVi : t.specialtiesEn).join(' · ')}
                </p>
              </div>
              <div className="pt-3 border-t border-[#E9EAEE] flex items-center justify-between">
                <span className="text-[11px] font-mono-tabular text-[#686D76] truncate">
                  {t.certifications[0]}
                </span>
                <Link
                  to={`/trainers/${t.id}`}
                  className="text-xs font-semibold text-[#17181C] hover:underline shrink-0"
                >
                  {locale === 'vi' ? 'Hồ sơ' : 'Profile'} →
                </Link>
              </div>
            </Surface>
          ))}
        </div>

        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={trainers.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
};

export const TrainerDetailPage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const navigate = useNavigate();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();

  const trainer = db.trainers.find((t) => t.id === id) ?? db.trainers[0];
  const upcoming = db.sessions
    .filter(
      (s) =>
        s.trainerId === trainer.id &&
        s.status === 'PUBLISHED' &&
        parseMs(s.startTime) > parseMs(db.demoClockIso),
    )
    .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
    .slice(0, 6);

  return (
    <div className="bg-[#F7F8FA]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-8">
        <Surface className="p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            <TrainerAvatar fullName={trainer.fullName} avatarCode={trainer.avatarCode} size="lg" />
            <div className="space-y-1.5">
              <p className="font-mono-tabular text-xs uppercase text-[#686D76]">
                {trainer.certifications.join(' · ')}
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#17181C]">
                {trainer.fullName}
              </h1>
              <p className="text-sm text-[#686D76] max-w-2xl">
                {locale === 'vi' ? trainer.bioVi : trainer.bioEn}
              </p>
            </div>
          </div>
          <Button
            variant="solar"
            onClick={() =>
              navigate(
                currentAccount?.role === 'MEMBER'
                  ? '/member/appointments'
                  : currentAccount?.role === 'TRAINER'
                    ? '/trainer/appointments'
                    : currentAccount?.role === 'MANAGER'
                      ? '/management/schedule'
                      : `/login?next=${encodeURIComponent('/member/appointments')}`,
              )
            }
          >
            {locale === 'vi' ? 'Đặt lịch PT 1-1' : 'Book 1-on-1 PT'}
          </Button>
        </Surface>

        <div className="space-y-3">
          <h2 className="font-display font-bold text-lg text-[#17181C]">
            {locale === 'vi' ? 'Lớp phụ trách sắp tới' : 'Assigned Upcoming Sessions'}
          </h2>
          <Surface className="divide-y divide-[#E9EAEE]">
            {upcoming.length === 0 ? (
              <div className="p-6 text-sm text-[#686D76]">
                {locale === 'vi' ? 'Chưa có lịch nhóm sắp tới.' : 'No upcoming group classes.'}
              </div>
            ) : (
              upcoming.map((s) => (
                <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#17181C]">
                      {locale === 'vi' ? s.titleVi : s.titleEn}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#686D76]">
                      {formatDisplayDate(s.startTime, locale)} · {formatDisplayTime(s.startTime)}–
                      {formatDisplayTime(s.endTime)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      navigate(
                        currentAccount?.role === 'MEMBER'
                          ? `/member/classes/${s.id}`
                          : currentAccount?.role === 'MANAGER'
                            ? `/management/sessions/${s.id}`
                            : currentAccount?.role === 'TRAINER'
                              ? `/trainer/classes/${s.id}`
                              : `/login?next=${encodeURIComponent(`/member/classes/${s.id}`)}`,
                      )
                    }
                  >
                    {locale === 'vi' ? 'Xem lớp' : 'View'}
                  </Button>
                </div>
              ))
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. PLANS COMPARISON MATRIX
// ---------------------------------------------------------------------------
export const PlansPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const currentAccount = useCurrentAccount();
  const { db } = useKinetiqStore();
  const [modeFilter, setModeFilter] = useState<'ALL' | 'OPEN_ACCESS' | 'GROUP_CLASS' | 'APPOINTMENT'>('ALL');

  const activePlans = useMemo(() => db.plans.filter((p) => p.isActive), [db.plans]);
  const maxAdvanceDays = useMemo(() => {
    const vals = (db.tierPolicies ?? []).filter((p) => p.isCurrent).map((p) => p.bookingAdvanceDays);
    return vals.length > 0 ? Math.max(...vals) : 21;
  }, [db.tierPolicies]);

  const plans = useMemo(() => {
    return activePlans.filter((plan) => {
      if (modeFilter === 'ALL') return true;
      const pv = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];
      return pv.entitlements.some((e) => e.deliveryModes.includes(modeFilter));
    });
  }, [activePlans, modeFilter]);

  return (
    <div className="bg-[#F7F8FA]">
      <CommercialPhotoHero
        assetKey="plansHero"
        locale={locale}
        kicker={locale === 'vi' ? 'GÓI HỘI VIÊN & QUYỀN LỢI' : 'MEMBERSHIP PLANS'}
        title={
          locale === 'vi'
            ? 'Lựa chọn nhịp độ phù hợp với hành trình của bạn.'
            : 'Membership designed around how you train.'
        }
        subtitle={
          locale === 'vi'
            ? 'Từ thẻ tập Gym tự do linh hoạt đến gói Pilates Reformer hoặc PT 1-1 chuyên biệt — quyền lợi đã chọn luôn được bảo toàn xuyên suốt thời hạn sử dụng.'
            : 'From open floor memberships to Reformer studios and 1-on-1 coaching, your active plan terms remain protected for the entire term.'
        }
      />

      <div className="kinetiq-container-editorial py-10 space-y-10">
        <div className="rounded-[16px] bg-[#17181C] text-white border border-[#25272C] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.18em] text-[#FFD43B]">
              KINETIQ PRESTIGE COLLECTION · CORE → PRO → ELITE → APEX
            </p>
            <h2 className="font-display font-bold text-xl sm:text-2xl">
              {locale === 'vi'
                ? `Hạng thẻ kim loại 3D & Đặc quyền hội viên gắn trực tiếp với ${activePlans.length} gói tập`
                : `3D Metal Card Tiers & Privileges Mapped Directly Across All ${activePlans.length} Plans`}
            </h2>
            <p className="text-xs sm:text-sm text-[#C4C8D0]">
              {locale === 'vi'
                ? `Xoay 360° bốn mẫu thẻ kim loại khắc chìm, tra cứu quyền mở lịch sớm đến ${maxAdvanceDays} ngày, chiết khấu mua thêm gói và hạn mức Vé khách mời hàng tháng.`
                : `Inspect all four 360° engraved metal cards, early booking windows up to ${maxAdvanceDays} days, add-on privileges, and monthly complimentary Guest Passes.`}
            </p>
          </div>
          <Button variant="solar" className="shrink-0" onClick={() => navigate('/membership-collection')}>
            {locale === 'vi' ? 'Mở Bộ sưu tập Thẻ 3D' : 'Explore 3D Card Studio'} →
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            activeId={modeFilter}
            onChange={(id) => setModeFilter(id as typeof modeFilter)}
            items={[
              { id: 'ALL', label: locale === 'vi' ? 'Tất cả gói' : 'All Plans', count: activePlans.length },
              { id: 'OPEN_ACCESS', label: locale === 'vi' ? 'Gym Tự do' : 'Open Access' },
              { id: 'GROUP_CLASS', label: locale === 'vi' ? 'Lớp Nhóm' : 'Group Classes' },
              { id: 'APPOINTMENT', label: locale === 'vi' ? 'PT 1-1 / Đánh giá' : '1-on-1 PT' },
            ]}
          />
          <Button variant="outline" size="sm" onClick={() => navigate('/policies')}>
            {locale === 'vi' ? 'Xem chính sách hủy & bảo lưu' : 'Cancellation & Freeze Rules'} →
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const pv = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];
            const featured = plan.isFeatured;
            return (
              <div
                key={plan.id}
                className={`rounded-[16px] p-5 border flex flex-col justify-between gap-5 ${
                  featured
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8]'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono-tabular text-xs uppercase ${featured ? 'text-[#C4C8D0]' : 'text-[#565B64]'}`}>
                      {plan.code}
                    </span>
                    {(plan.badgeTextVi || plan.badgeTextEn || plan.badgeText) && (
                      <span className="px-2 py-0.5 rounded bg-[#FFD43B] text-[#17181C] text-[10px] font-bold">
                        {locale === 'vi'
                          ? plan.badgeTextVi ?? plan.badgeText
                          : plan.badgeTextEn ?? plan.badgeText}
                      </span>
                    )}
                  </div>
                  <div>
                    <h2 className="font-display font-bold text-lg">
                      {locale === 'vi' ? plan.nameVi : plan.nameEn}
                    </h2>
                    <p className={`text-xs mt-1 ${featured ? 'text-[#C4C8D0]' : 'text-[#686D76]'}`}>
                      {locale === 'vi' ? plan.summaryVi : plan.summaryEn}
                    </p>
                  </div>

                  <div>
                    <p className="font-mono-tabular text-2xl font-extrabold">
                      {formatVnd(pv.priceVnd, locale)}
                    </p>
                    <p className={`text-xs mt-0.5 ${featured ? 'text-[#A6AAB3]' : 'text-[#686D76]'}`}>
                      {locale === 'vi' ? `Thời hạn ${pv.durationDays} ngày` : `${pv.durationDays}-day validity`}
                    </p>
                  </div>

                  <ul className="space-y-2 pt-3 border-t border-current/10 text-xs">
                    {pv.entitlements.map((ent) => (
                      <li key={ent.id} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#FFD43B] shrink-0 mt-0.5" />
                        <span>{locale === 'vi' ? ent.labelVi : ent.labelEn}</span>
                      </li>
                    ))}
                    <li className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#FFD43B] shrink-0 mt-0.5" />
                      <span>
                        {locale === 'vi'
                          ? `Hủy miễn phí ≥${pv.policy.cancellationDeadlineHours} giờ · Bảo lưu tối đa ${pv.policy.maxFreezeDays} ngày`
                          : `Free cancel ≥${pv.policy.cancellationDeadlineHours}h · Max ${pv.policy.maxFreezeDays} days freeze`}
                      </span>
                    </li>
                  </ul>
                </div>

                <Button
                  variant={featured ? 'solar' : 'carbon'}
                  className="w-full"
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
                >
                  {locale === 'vi' ? 'Đăng ký & Thanh toán' : 'Purchase via Checkout'}
                </Button>
              </div>
            );
          })}
        </div>

        {/* Comparison Matrix — Mobile Cards + Desktop Table */}
        <div className="md:hidden space-y-3">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? `So sánh nhanh ${activePlans.length} Gói Hội viên` : `${activePlans.length}-Plan Quick Comparison`}
          </h2>
          {activePlans.map((p) => {
            const pv = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
            return (
              <Surface key={`mob_${p.id}`} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm text-[#17181C]">{locale === 'vi' ? p.nameVi : p.nameEn}</p>
                    <p className="font-mono-tabular text-[11px] text-[#686D76]">
                      {p.code} · {pv.durationDays} {locale === 'vi' ? 'ngày' : 'days'}
                    </p>
                  </div>
                  <p className="font-mono-tabular font-extrabold text-sm text-[#17181C]">
                    {formatVnd(pv.priceVnd, locale)}
                  </p>
                </div>
                <p className="text-[#494D56]">
                  {pv.entitlements.map((e) => (locale === 'vi' ? e.labelVi : e.labelEn)).join(' · ')}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-[#E9EAEE]">
                  <span className="font-mono-tabular text-[11px] text-[#565B64]">
                    {locale === 'vi'
                      ? `Hủy ≥${pv.policy.cancellationDeadlineHours}h · Bảo lưu ${pv.policy.maxFreezeDays} ngày`
                      : `Cancel ≥${pv.policy.cancellationDeadlineHours}h · Freeze ${pv.policy.maxFreezeDays}d`}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      navigate(
                        currentAccount?.role === 'MEMBER'
                          ? `/member/checkout?plan=${p.id}`
                          : currentAccount?.role === 'RECEPTIONIST'
                            ? '/reception/sales'
                            : `/login?next=${encodeURIComponent(`/member/checkout?plan=${p.id}`)}`,
                      )
                    }
                  >
                    {locale === 'vi' ? 'Chọn gói' : 'Select'}
                  </Button>
                </div>
              </Surface>
            );
          })}
        </div>

        <Surface className="hidden md:block overflow-x-auto">
          <div className="px-5 py-4 border-b border-[#E9EAEE]">
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? `Bảng So sánh Thông số ${activePlans.length} Gói Hội viên` : `${activePlans.length}-Plan Comparison Matrix`}
            </h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#565B64]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Tên gói / Mã' : 'Plan / Code'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thời hạn' : 'Duration'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Quyền lợi chính' : 'Entitlements'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Mốc hủy / Bảo lưu' : 'Cancel / Freeze'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Giá hiện hành' : 'Current Price'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Chọn gói' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {activePlans.map((p) => {
                const pv = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
                return (
                  <tr key={p.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-bold text-[#17181C]">{locale === 'vi' ? p.nameVi : p.nameEn}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">{p.code}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{pv.durationDays} {locale === 'vi' ? 'ngày' : 'days'}</td>
                    <td className="py-3 px-4">
                      {pv.entitlements.map((e) => (locale === 'vi' ? e.labelVi : e.labelEn)).join(' + ')}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                      {locale === 'vi'
                        ? `≥${pv.policy.cancellationDeadlineHours} giờ · ${pv.policy.maxFreezeDays} ngày`
                        : `≥${pv.policy.cancellationDeadlineHours}h · ${pv.policy.maxFreezeDays}d`}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-extrabold text-[#17181C] whitespace-nowrap">
                      {formatVnd(pv.priceVnd, locale)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          navigate(
                            currentAccount?.role === 'MEMBER'
                              ? `/member/checkout?plan=${p.id}`
                              : currentAccount?.role === 'RECEPTIONIST'
                                ? '/reception/sales'
                                : `/login?next=${encodeURIComponent(`/member/checkout?plan=${p.id}`)}`,
                          )
                        }
                      >
                        {locale === 'vi' ? 'Thanh toán' : 'Checkout'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Surface>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. PUBLIC FACILITY PAGE (WITH 3D + 2D SPATIAL VIEWER)
// ---------------------------------------------------------------------------
export const PublicFacilityPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();

  return (
    <div className="bg-[#F7F8FA]">
      <MinimalPageHeader
        kicker={locale === 'vi' ? 'KHÔNG GIAN FLAGSHIP 1.180 m² · LOUNGE BAR, LOCKER & SAUNA' : '1,180 m² FLAGSHIP · LOUNGE BAR, LOCKERS & SAUNA'}
        title={locale === 'vi' ? 'Khám phá 5 phân khu trực quan trước khi ghé thăm.' : 'Explore all 5 studios & zones before you visit.'}
        subtitle={
          locale === 'vi'
            ? 'Chuyển đổi linh hoạt giữa mô hình 3D tương tác và mặt bằng 2D để xem từng phòng tập, số lượng máy Pilates Reformer và tình trạng lớp hiện tại.'
            : 'Orbit our interactive 3D studio tour or switch to the 2D floorplan to preview each training room, Reformer station, and live schedule.'
        }
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đặt lịch tham quan & tập thử' : 'Book Studio Tour & Trial'}
          </Button>
        }
      />

      <div id="facility-spatial-viewer" className="kinetiq-container-editorial py-10 scroll-mt-24">
        <FacilitySpatialViewer />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. TRIAL REGISTRATION PAGE
// ---------------------------------------------------------------------------
export const TrialPage: React.FC = () => {
  const locale = useLocale();

  return (
    <div className="bg-[#F7F8FA]">
      <CommercialPhotoHero
        assetKey="pilates"
        locale={locale}
        compact
        kicker={locale === 'vi' ? 'TRẢI NGHIỆM MIỄN PHÍ 01 BUỔI' : 'COMPLIMENTARY TRIAL'}
        title={locale === 'vi' ? 'Đăng ký tập thử tại KINETIQ.' : 'Book your first session at KINETIQ.'}
        subtitle={
          locale === 'vi'
            ? 'Chọn bộ môn và khung giờ phù hợp — đội ngũ tư vấn KINETIQ sẽ xác nhận lịch đón tiếp và sắp xếp phòng tập cho bạn trong ngày.'
            : 'Pick your preferred discipline and window — our front-desk concierge will confirm your trial schedule and studio preparation.'
        }
      />
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <Surface className="p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Quy trình đón tiếp khách trải nghiệm' : 'What happens next'}
            </h2>
            <ol className="space-y-3 text-xs text-[#686D76]">
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">01.</span>
                <span>
                  {locale === 'vi'
                    ? 'Yêu cầu đăng ký của bạn được chuyển thẳng đến quầy Lễ tân KINETIQ.'
                    : 'Your request arrives directly at the KINETIQ Front Desk.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">02.</span>
                <span>
                  {locale === 'vi'
                    ? 'Lễ tân liên hệ xác nhận khung giờ tập thử và giới thiệu HLV hướng dẫn phù hợp.'
                    : 'Our concierge confirms your trial time slot and pairs you with a studio coach.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">03.</span>
                <span>
                  {locale === 'vi'
                    ? 'Nhận mã QR check-in và trải nghiệm trọn vẹn khu Gym, Yoga, Pilates hoặc Dance.'
                    : 'Receive your digital pass and experience all 5 training studios.'}
                </span>
              </li>
            </ol>
          </Surface>
        </div>
        <div className="lg:col-span-7">
          <TrialForm />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 8. CONTACT, FAQ, POLICIES
// ---------------------------------------------------------------------------
export const ContactPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();

  return (
    <div className="bg-[#F7F8FA]">
      <MinimalPageHeader
        kicker={locale === 'vi' ? 'LIÊN HỆ TRUNG TÂM' : 'CONTACT CENTER'}
        title={db.settings.centerName}
        subtitle={locale === 'vi' ? db.settings.addressVi : db.settings.addressEn}
      />

      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-4">
          <Surface className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#17181C] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Địa chỉ Flagship' : 'Flagship Studio Address'}
                </p>
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi' ? db.settings.addressVi : db.settings.addressEn}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[#17181C] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Giờ mở cửa' : 'Operating Hours'}
                </p>
                <p className="font-mono-tabular text-xs text-[#686D76]">
                  {db.settings.openHour} – {db.settings.closeHour} ({db.settings.timezone})
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#17181C] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#17181C]">Hotline</p>
                <p className="font-mono-tabular text-xs text-[#565B64]">
                  {db.settings.contactPhone || '028 3822 8899'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#17181C] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#17181C]">Email</p>
                <p className="font-mono-tabular text-xs text-[#565B64]">
                  {db.settings.contactEmail || 'concierge@kinetiq.vn'}
                </p>
              </div>
            </div>
          </Surface>
        </div>

        <div className="lg:col-span-7">
          <TrialForm />
        </div>
      </div>
    </div>
  );
};

export const FaqPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();
  const [cat, setCat] = useState<'ALL' | 'MEMBERSHIP' | 'BOOKING' | 'EQUIPMENT' | 'BILLING'>('ALL');
  const [search, setSearch] = useState('');
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const items = [
    {
      cat: 'BOOKING',
      qVi: 'Chính sách hủy đặt chỗ và hoàn lượt hoạt động ra sao?',
      qEn: 'How does timely vs late cancellation work?',
      aVi: `Hủy trước ít nhất ${db.settings.cancellationDeadlineHours} giờ trước giờ lớp bắt đầu được hoàn 100% lượt về số dư gói của bạn. Hủy trong vòng ${db.settings.cancellationDeadlineHours} giờ cuối sẽ khấu trừ 1 lượt theo quy định giữ chỗ công bằng.`,
      aEn: `Cancelling at least ${db.settings.cancellationDeadlineHours}h prior restores your reserved credit. Late cancellations within ${db.settings.cancellationDeadlineHours}h forfeit 1 credit per studio policy.`,
    },
    {
      cat: 'BOOKING',
      qVi: 'Khi vào Danh sách chờ (Waitlist), tôi có bị trừ lượt không?',
      qEn: 'Does joining the waitlist deduct credits?',
      aVi: `Không. Tham gia hàng chờ không khấu trừ hay giữ trước lượt tập. Bạn chỉ sử dụng 1 lượt khi có chỗ trống và bạn bấm xác nhận lời mời nhận chỗ (trong ${db.settings.waitlistOfferDurationMinutes} phút).`,
      aEn: `No. Credits are reserved only when you accept an active ${db.settings.waitlistOfferDurationMinutes}-minute spot offer.`,
    },
    {
      cat: 'BOOKING',
      qVi: `Điều gì xảy ra nếu tôi bỏ lỡ lời mời ${db.settings.waitlistOfferDurationMinutes} phút từ Danh sách chờ?`,
      qEn: `What happens if a ${db.settings.waitlistOfferDurationMinutes}-minute waitlist offer expires?`,
      aVi: `Khi quá hạn ${db.settings.waitlistOfferDurationMinutes} phút, suất giữ tạm tự động được giải phóng cho hội viên xếp hàng kế tiếp mà không ảnh hưởng đến lượt tập của bạn.`,
      aEn: `Once the ${db.settings.waitlistOfferDurationMinutes}-minute hold expires, the system offers the spot to the next queued member with zero penalty.`,
    },
    {
      cat: 'EQUIPMENT',
      qVi: 'Nếu máy Pilates Reformer bảo trì thì sức chứa lớp xử lý thế nào?',
      qEn: 'What happens if a Pilates Reformer enters maintenance?',
      aVi: 'Sức chứa lớp được tính theo đúng số máy đang hoạt động tốt tại studio. Nếu có máy bảo trì, các suất đặt trước sẽ được ưu tiên chuyển sang máy dự phòng còn trống hoặc bảo lưu hoàn đủ lượt cho học viên.',
      aEn: 'Session capacity reflects live operational machines; affected bookings automatically move to available spare units or receive a full credit restore.',
    },
    {
      cat: 'EQUIPMENT',
      qVi: 'Tôi có biết trước máy Reformer nào dành cho mình không?',
      qEn: 'How are Reformer stations assigned?',
      aVi: 'Mỗi đặt chỗ Pilates Reformer được gắn cố định một mã máy sẵn sàng phục vụ, hiển thị trực tiếp trên vé lớp của bạn và trên sơ đồ studio.',
      aEn: 'Each confirmed Pilates Reformer booking reserves a dedicated operational station displayed directly on your class pass and studio map.',
    },
    {
      cat: 'BOOKING',
      qVi: 'Check-in ở lễ tân và Điểm danh lớp của HLV khác nhau thế nào?',
      qEn: 'How do Reception Check-In and Trainer Attendance differ?',
      aVi: 'Check-in lễ tân xác nhận quyền vào khu tập luyện khi bạn đến. Lượt lớp nhóm chỉ được tính 1 lần duy nhất khi HLV xác nhận Có mặt tại studio.',
      aEn: 'Reception check-in grants facility entry upon arrival. Group-class credits are settled once when your coach confirms attendance.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Nếu trung tâm cập nhật giá hoặc số buổi của gói tập sau khi tôi mua thì sao?',
      qEn: 'What happens if a plan changes price or credits after I buy it?',
      aVi: 'Quyền lợi gói bạn đã mua hoàn toàn được giữ nguyên cho đến hết hạn thẻ. Mọi điều chỉnh mới chỉ áp dụng cho lượt đăng ký mới sau thời điểm cập nhật.',
      aEn: 'Your purchased membership retains its exact original benefits and policies until expiry; revisions only apply to new purchases.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Tôi có thể giữ đồng thời nhiều gói hội viên khác nhau không?',
      qEn: 'Can I hold multiple active memberships simultaneously?',
      aVi: 'Có. Bạn có thể sở hữu song song gói All Access và gói Pilates Reformer 8. Khi đặt lớp, hệ thống gợi ý đúng gói phù hợp hoặc cho phép bạn chọn nguồn lượt ưu tiên.',
      aEn: 'Yes. You can hold All Access alongside Pilates Reformer 8, and pick which eligible membership covers each booking.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Bảo lưu gói hội viên hoạt động như thế nào?',
      qEn: 'How does membership freeze and resume work?',
      aVi: 'Khi tạm bảo lưu, các lịch đặt sắp tới thuộc gói đó sẽ được giải phóng cho người khác. Khi mở lại thẻ, thời hạn sử dụng của gói được cộng bù đúng số ngày bảo lưu hợp lệ.',
      aEn: 'Freezing pauses the membership and releases upcoming bookings. Resuming automatically extends validity by approved frozen days.',
    },
    {
      cat: 'BILLING',
      qVi: 'Các phương thức thanh toán được hỗ trợ tại KINETIQ là gì?',
      qEn: 'Which payment channels are supported at KINETIQ?',
      aVi: 'Hỗ trợ chuyển khoản VietQR, thẻ thanh toán kèm xác thực bảo mật, và thanh toán trực tiếp tại quầy lễ tân.',
      aEn: 'Supported options include VietQR bank transfer, verified card checkout, and front-desk reception POS.',
    },
    {
      cat: 'BILLING',
      qVi: 'Thanh toán không thành công có bị trừ lượt hay kích hoạt gói nhầm không?',
      qEn: 'Can a failed payment accidentally activate a membership?',
      aVi: 'Không. Giao dịch chưa hoàn tất thanh toán sẽ giữ gói ở trạng thái chờ thanh toán và không cấp bất kỳ lượt tập nào.',
      aEn: 'Never. Declined payments leave the membership pending without issuing any training credits.',
    },
    {
      cat: 'BILLING',
      qVi: 'Quy định hoàn tiền được kiểm soát ra sao?',
      qEn: 'How are refunds handled?',
      aVi: 'Khoản hoàn tiền luôn nằm trong phần giá trị thực thu còn lại của hóa đơn, có ghi nhận lý do rõ ràng và xử lý bởi bộ phận Kế toán.',
      aEn: 'Refunds are strictly bounded by remaining collected invoice balance with an audited reason recorded by Accounting.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Tôi có thể đặt lịch tập 1-1 cùng huấn luyện viên yêu thích không?',
      qEn: 'Can I book private 1-on-1 Personal Training appointments?',
      aVi: 'Có. Với gói PT 1-1 hoặc Pilates Pro, bạn chọn bộ môn, huấn luyện viên và khung giờ trống phù hợp ngay trong Cổng Hội viên.',
      aEn: 'Yes. With PT 1-on-1 or Pilates Pro, choose your coach and available time slot directly inside the Member Portal.',
    },
  ];

  const filtered = items.filter((item) => {
    if (cat !== 'ALL' && item.cat !== cat) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.qVi.toLowerCase().includes(q) ||
      item.aVi.toLowerCase().includes(q) ||
      item.qEn.toLowerCase().includes(q) ||
      item.aEn.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-[#F7F8FA]">
      <MinimalPageHeader
        kicker="FAQ"
        title={locale === 'vi' ? `Câu hỏi thường gặp (${filtered.length})` : `Frequently Asked Questions (${filtered.length})`}
        subtitle={
          locale === 'vi'
            ? 'Giải đáp chi tiết về đặt lịch, danh sách chờ, bảo lưu gói tập và thanh toán tại KINETIQ.'
            : 'Clear answers about booking schedules, waitlists, membership freezes, and billing at KINETIQ.'
        }
        cta={
          <Button variant="solar" onClick={() => navigate('/policies')}>
            {locale === 'vi' ? 'Xem Chính sách & Quy định' : 'Read Policies'} →
          </Button>
        }
      />

      <div className="max-w-[980px] mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Surface className="p-4 flex flex-wrap items-center justify-between gap-3">
          <Tabs
            activeId={cat}
            onChange={(id) => {
              setCat(id as typeof cat);
              setOpenIdx(0);
            }}
            items={[
              { id: 'ALL', label: locale === 'vi' ? 'Tất cả' : 'All', count: items.length },
              { id: 'BOOKING', label: locale === 'vi' ? 'Đặt chỗ & Check-in' : 'Booking' },
              { id: 'MEMBERSHIP', label: locale === 'vi' ? 'Gói & Bảo lưu' : 'Memberships' },
              { id: 'EQUIPMENT', label: locale === 'vi' ? 'Thiết bị & Pilates' : 'Equipment' },
              { id: 'BILLING', label: locale === 'vi' ? 'Thanh toán & Hoàn tiền' : 'Billing' },
            ]}
          />
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder={locale === 'vi' ? 'Tìm câu hỏi...' : 'Search FAQ...'}
            className="w-full sm:w-64"
          />
        </Surface>

        <div className="space-y-3">
          {filtered.map((item, i) => {
            const open = openIdx === i;
            return (
              <Surface key={item.qEn} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('ui.toggle');
                    setOpenIdx(open ? null : i);
                  }}
                  className="w-full p-5 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#F7F8FA]"
                >
                  <div>
                    <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#686D76]">
                      {FAQ_CAT_LABELS[item.cat]?.[locale] ?? item.cat}
                    </span>
                    <h2 className="text-base font-bold text-[#17181C] mt-0.5">
                      {locale === 'vi' ? item.qVi : item.qEn}
                    </h2>
                  </div>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-[#686D76] transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <div className="px-5 pb-5 pt-1 text-sm text-[#494D56] leading-relaxed border-t border-[#E9EAEE]">
                    {locale === 'vi' ? item.aVi : item.aEn}
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const PoliciesPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();

  const sections = [
    {
      num: '01',
      titleVi: 'Quy tắc Đặt chỗ & Mốc Hủy lịch',
      titleEn: 'Reservation & Cancellation Cutoffs',
      bodyVi: `Hủy chỗ trước giờ bắt đầu tối thiểu ${db.settings.cancellationDeadlineHours} giờ sẽ được hoàn lại toàn bộ lượt đặt trước. Hủy trễ hơn mốc ${db.settings.cancellationDeadlineHours} giờ sẽ khấu trừ 1 lượt theo quy định giữ chỗ công bằng. Nếu trung tâm điều chỉnh hoặc hủy lớp, 100% lượt được hoàn lại kèm thông báo.`,
      bodyEn: `Cancellations made at least ${db.settings.cancellationDeadlineHours}h before start restore 100% of reserved credits. Late cancellations forfeit 1 credit. Center-cancelled sessions always restore 100% credits and notify attendees.`,
    },
    {
      num: '02',
      titleVi: 'Cửa sổ Điểm danh & Vắng mặt',
      titleEn: 'Attendance Window & No-Show Policy',
      bodyVi: `Huấn luyện viên mở điểm danh trước giờ lớp ${db.settings.attendanceOpenBeforeMinutes} phút. Trường hợp học viên vắng không báo trước được chốt tối thiểu sau ${db.settings.noShowFinalizeAfterMinutes} phút kể từ giờ bắt đầu.`,
      bodyEn: `Coach attendance opens ${db.settings.attendanceOpenBeforeMinutes}m prior to start. Unattended reservations finalize as no-show no earlier than ${db.settings.noShowFinalizeAfterMinutes}m after start.`,
    },
    {
      num: '03',
      titleVi: 'Bảo toàn Quyền lợi Gói & Bảo lưu Thẻ',
      titleEn: 'Protected Membership Terms & Freeze',
      bodyVi: 'Quyền lợi và chính sách của gói bạn đã mua được giữ nguyên suốt kỳ hạn. Khi tạm bảo lưu thẻ, lịch đặt tương lai được giải phóng và ngày hết hạn được cộng bù đúng số ngày bảo lưu khi mở lại.',
      bodyEn: 'Your purchased membership benefits remain protected throughout your term. Freezing releases future reservations, and resuming extends expiration by approved frozen days.',
    },
    {
      num: '04',
      titleVi: 'An toàn Thiết bị & Sức chứa Studio',
      titleEn: 'Equipment Safety & Studio Capacity',
      bodyVi: 'Các lớp chuyên biệt (như Pilates Reformer) luôn giới hạn chỗ đúng theo số máy đạt chuẩn an toàn vận hành. Nếu có thiết bị bảo trì, học viên được ưu tiên sắp xếp sang máy dự phòng hoặc hoàn đủ lượt.',
      bodyEn: 'Equipment-based studio classes automatically match capacity to safety-checked operational units, reassigning spare stations or restoring credits if needed.',
    },
    {
      num: '05',
      titleVi: 'Thanh toán & Chính sách Hoàn tiền',
      titleEn: 'Billing Verification & Capped Refunds',
      bodyVi: 'Gói hội viên chỉ kích hoạt và cấp lượt tập sau khi thanh toán hoàn tất. Mọi hoàn tiền đều giới hạn theo phần thực thu còn lại và lưu nhận chứng từ kế toán minh bạch.',
      bodyEn: 'Memberships activate strictly after confirmed payment. Refunds remain strictly capped within collected net value.',
    },
    {
      num: '06',
      titleVi: 'Check-in Cổng & Quyền Khu vực',
      titleEn: 'Facility Entry & Zone Access',
      bodyVi: 'Hội viên cần có thẻ còn hiệu lực khi check-in vào trung tâm. Quét mã vào cổng chỉ ghi nhận hiện diện tại cơ sở và không trừ nhầm lượt lớp nhóm.',
      bodyEn: 'Entry requires an active membership at check-in time. Front-desk check-in never consumes group-class credits.',
    },
    {
      num: '07',
      titleVi: 'Đặt lịch Huấn luyện Cá nhân 1-1',
      titleEn: '1-on-1 Personal Training Appointments',
      bodyVi: 'Lịch hẹn PT 1-1 kiểm tra đồng thời ca làm việc của HLV và quỹ lượt cá nhân còn hiệu lực trước khi xác nhận lịch.',
      bodyEn: 'Private PT appointments validate coach schedule availability and valid PT credits together before confirming.',
    },
    {
      num: '08',
      titleVi: 'Bảo mật Tài khoản & Quyền Riêng tư',
      titleEn: 'Account Privacy & Access Boundaries',
      bodyVi: 'Dữ liệu cá nhân, lịch sử thanh toán và hồ sơ tập luyện của hội viên được bảo vệ theo đúng phạm vi vai trò truy cập.',
      bodyEn: 'Member personal data, invoices, and attendance histories remain strictly scoped to authorized roles.',
    },
  ];

  const slaRows = [
    { kVi: 'Mốc hủy lớp hoàn 100% lượt', kEn: 'Timely Cancellation Cutoff', v: `≥ ${db.settings.cancellationDeadlineHours} giờ / hours` },
    { kVi: 'Thời hạn xác nhận lời mời Danh sách chờ', kEn: 'Waitlist Offer Window', v: `${db.settings.waitlistOfferDurationMinutes} phút / minutes` },
    { kVi: 'Mở điểm danh trước giờ lớp', kEn: 'Attendance Window Open', v: `-${db.settings.attendanceOpenBeforeMinutes} phút / minutes` },
    { kVi: 'Mốc tối thiểu chốt vắng mặt sau giờ bắt đầu', kEn: 'No-Show Finalize Grace', v: `+${db.settings.noShowFinalizeAfterMinutes} phút / minutes` },
    { kVi: 'Giờ mở cửa tổ hợp KINETIQ', kEn: 'Facility Operating Hours', v: `${db.settings.openHour} – ${db.settings.closeHour}` },
  ];

  return (
    <div className="bg-[#F7F8FA]">
      <MinimalPageHeader
        kicker={locale === 'vi' ? 'CHÍNH SÁCH & QUY ĐỊNH TRUNG TÂM' : 'CENTER POLICIES & SLA'}
        title={locale === 'vi' ? 'Quy định Vận hành & Cam kết Trải nghiệm' : 'Operational Policies & Service Standards'}
        subtitle={
          locale === 'vi'
            ? 'Áp dụng thống nhất trên toàn bộ trung tâm KINETIQ nhằm bảo vệ sự công bằng và chất lượng từng buổi tập.'
            : 'Applied consistently across KINETIQ to ensure fairness, studio readiness, and clear member rights.'
        }
      />

      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-10 space-y-8">
        <Surface className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EAEE] bg-white">
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Quy tắc & Khung giờ Áp dụng Hiện hành' : 'Current Center Policy & Hours'}
            </h2>
          </div>
          <div className="divide-y divide-[#E9EAEE]">
            {slaRows.map((row) => (
              <div key={row.kEn} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <span className="font-medium text-[#17181C]">{locale === 'vi' ? row.kVi : row.kEn}</span>
                <span className="font-mono-tabular font-bold px-2.5 py-1 rounded bg-[#F0F1F3] text-[#17181C]">
                  {row.v}
                </span>
              </div>
            ))}
          </div>
        </Surface>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sections.map((sec) => (
            <Surface key={sec.num} className="p-5 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-xs font-bold px-2 py-0.5 rounded bg-[#17181C] text-[#FFD43B]">
                  {sec.num}
                </span>
                <h2 className="font-display font-bold text-base text-[#17181C]">
                  {locale === 'vi' ? sec.titleVi : sec.titleEn}
                </h2>
              </div>
              <p className="text-xs text-[#494D56] leading-relaxed">
                {locale === 'vi' ? sec.bodyVi : sec.bodyEn}
              </p>
            </Surface>
          ))}
        </div>
      </div>
    </div>
  );
};
