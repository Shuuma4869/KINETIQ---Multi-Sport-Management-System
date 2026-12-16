import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Filter,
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
import { MediaFrame } from '../../shared/ui/MediaFrame';
import {
  Button,
  EmptyState,
  Pagination,
  SearchField,
  Select,
  StatusBadge,
  Surface,
  Tabs,
} from '../../shared/ui/Primitives';
import { TrainerAvatar } from '../../shared/ui/TrainerAvatar';
import { FacilitySpatialViewer } from '../../widgets/facility-viewer/FacilitySpatialViewer';

const PageHero: React.FC<{
  kicker: string;
  title: string;
  subtitle: string;
  cta?: React.ReactNode;
}> = ({ kicker, title, subtitle, cta }) => (
  <section className="bg-white border-b border-[#E2E4E8]">
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
      <div className="max-w-2xl space-y-2.5">
        <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">{kicker}</p>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-[-0.025em] text-[#17181C]">
          {title}
        </h1>
        <p className="text-sm sm:text-base text-[#686D76] leading-relaxed">{subtitle}</p>
      </div>
      {cta && <div className="shrink-0">{cta}</div>}
    </div>
  </section>
);

// ---------------------------------------------------------------------------
// 1. ABOUT PAGE
// ---------------------------------------------------------------------------
export const AboutPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();

  return (
    <div className="bg-[#F7F8FA]">
      <PageHero
        kicker={locale === 'vi' ? 'VỀ KINETIQ SOLAR VELOCITY' : 'ABOUT KINETIQ'}
        title={
          locale === 'vi'
            ? 'Tổ hợp thể thao đa bộ môn vận hành trên kiến trúc chuẩn xác.'
            : 'A multi-discipline athletic complex built on operational precision.'
        }
        subtitle={
          locale === 'vi'
            ? 'KINETIQ hợp nhất Gym sức mạnh, Yoga, Pilates Reformer, Shuffle Dance và Personal Training trong một trung tâm ~850 m² với dữ liệu tài nguyên đồng bộ thời gian thực.'
            : 'KINETIQ unites Strength Gym, Yoga, Pilates Reformer, Shuffle Dance, and Personal Training inside an ~850 m² facility synchronized by live capacity and entitlement ledgers.'
        }
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đăng ký tập thử' : 'Book Free Trial'}
          </Button>
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 rounded-[16px] overflow-hidden border border-[#E2E4E8] h-[360px]">
            <MediaFrame assetKey="pt" locale={locale} className="w-full h-full" />
          </div>
          <div className="lg:col-span-6 space-y-5">
            <h2 className="font-display font-bold text-2xl text-[#17181C]">
              {locale === 'vi' ? 'Năm phân khu — Một hệ thống thống nhất' : 'Five zones — One unified engine'}
            </h2>
            <p className="text-sm text-[#686D76] leading-relaxed">
              {locale === 'vi'
                ? 'Mỗi đặt chỗ của hội viên đều liên kết trực tiếp với phiên bản gói quyền lợi (PlanVersion), sổ cái lượt tập (CreditLedger), lịch trình huấn luyện viên và trạng thái kỹ thuật của từng thiết bị.'
                : 'Every member reservation is atomically bound to an immutable PlanVersion, an append-only CreditLedger, certified coach schedules, and live machine readiness.'}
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
      <PageHero
        kicker={locale === 'vi' ? 'DANH MỤC BỘ MÔN' : 'DISCIPLINE DIRECTORY'}
        title={locale === 'vi' ? 'Năm bộ môn — Ba mô hình cung ứng dịch vụ.' : 'Five disciplines — Three delivery modes.'}
        subtitle={
          locale === 'vi'
            ? 'Từ tập tự do Open Access, lớp nhóm giới hạn theo thiết bị đến lịch hẹn 1-1 chuyên biệt.'
            : 'Covering Open Access floor training, equipment-capped Group Classes, and 1-on-1 Personal Training.'}
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {db.disciplines.map((disc) => {
          const services = db.services.filter((s) => s.disciplineId === disc.id);
          return (
            <Surface key={disc.id} className="overflow-hidden flex flex-col">
              <MediaFrame assetKey={disc.assetKey} locale={locale} className="h-52 w-full" />
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#686D76]">
                    <span>{disc.supportedModes.join(' · ')}</span>
                    <span>{disc.defaultDifficulty}</span>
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
      <PageHero
        kicker={disc.supportedModes.join(' / ')}
        title={locale === 'vi' ? disc.nameVi : disc.nameEn}
        subtitle={locale === 'vi' ? disc.descriptionVi : disc.descriptionEn}
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đăng ký tập thử bộ môn này' : 'Try this discipline'}
          </Button>
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-10">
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
                    <span>{srv.durationMinutes} min</span>
                  </div>
                  <p className="text-sm font-bold text-[#17181C]">
                    {locale === 'vi' ? srv.nameVi : srv.nameEn}
                  </p>
                  <p className="text-xs text-[#686D76]">
                    {locale === 'vi' ? srv.descriptionVi : srv.descriptionEn}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[#17181C] pt-1">
                    {locale === 'vi' ? 'Sức chứa chuẩn' : 'Default cap'}: {srv.defaultCapacity} ·{' '}
                    {locale === 'vi' ? 'Dọn phòng' : 'Buffer'}: {srv.cleaningBufferMinutes}m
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
                title={locale === 'vi' ? 'Mở cửa tập tự do hằng ngày 06:00–22:00' : 'Open daily 06:00–22:00'}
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
                        <Button size="sm" variant="solar" onClick={() => navigate(`/member/classes/${s.id}`)}>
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
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="bg-[#F7F8FA]">
      <PageHero
        kicker={locale === 'vi' ? 'LỊCH TẬP TRỰC TIẾP' : 'LIVE GROUP TIMETABLE'}
        title={locale === 'vi' ? `Lịch lớp nhóm (${filtered.length} buổi)` : `Group Timetable (${filtered.length} sessions)`}
        subtitle={
          locale === 'vi'
            ? 'Sức chứa hiển thị phản ánh trực tiếp số lượng thiết bị đạt chuẩn (ví dụ Pilates Reformer tự động giới hạn theo máy đang vận hành).'
            : 'Capacity shown reflects live operational equipment availability (e.g. Reformer sessions cap automatically if a unit enters maintenance).'
        }
        cta={
          <Button variant="solar" onClick={() => navigate(currentAccount ? '/member/explore' : '/trial')}>
            {currentAccount
              ? locale === 'vi'
                ? 'Vào Cổng Hội viên đặt lịch'
                : 'Book in Member Portal'
              : locale === 'vi'
                ? 'Đăng ký tập thử'
                : 'Book Free Trial'}
          </Button>
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Surface className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="text-xs font-medium text-[#17181C] block mb-1.5">
                {locale === 'vi' ? 'Tìm tên lớp hoặc HLV' : 'Search class or coach'}
              </label>
              <SearchField
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setPage(1);
                }}
                placeholder={locale === 'vi' ? 'Reformer, Yoga, Bảo Ngọc...' : 'Reformer, Yoga, Coach...'}
              />
            </div>

            <Select
              label={locale === 'vi' ? 'Bộ môn' : 'Discipline'}
              value={discFilter}
              onChange={(e) => {
                setDiscFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">{locale === 'vi' ? 'Tất cả bộ môn' : 'All disciplines'}</option>
              {db.disciplines
                .filter((d) => d.supportedModes.includes('GROUP_CLASS'))
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {locale === 'vi' ? d.nameVi : d.nameEn}
                  </option>
                ))}
            </Select>

            <Select
              label={locale === 'vi' ? 'Ngày tập' : 'Date'}
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">{locale === 'vi' ? `Tất cả ngày (${dateKeys.length})` : `All dates (${dateKeys.length})`}</option>
              {dateKeys.map((dk) => (
                <option key={dk} value={dk}>
                  {dk}
                </option>
              ))}
            </Select>

            <Select
              label={locale === 'vi' ? 'Huấn luyện viên' : 'Trainer'}
              value={trainerFilter}
              onChange={(e) => {
                setTrainerFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">{locale === 'vi' ? `Tất cả HLV (${db.trainers.length})` : `All trainers (${db.trainers.length})`}</option>
              {db.trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </Select>

            <Button
              variant="outline"
              onClick={() => {
                setSearch('');
                setDiscFilter('ALL');
                setTrainerFilter('ALL');
                setDateFilter('ALL');
                setOnlyOpenSpots(false);
                setPage(1);
              }}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{locale === 'vi' ? 'Xóa bộ lọc' : 'Reset'}</span>
            </Button>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#17181C] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOpenSpots}
                onChange={(e) => {
                  setOnlyOpenSpots(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#17181C]"
              />
              <span>{locale === 'vi' ? 'Chỉ hiển thị các lớp còn chỗ trống' : 'Open spots only'}</span>
            </label>
            <span className="font-mono-tabular text-xs text-[#686D76]">
              {filtered.length} {locale === 'vi' ? 'buổi phù hợp' : 'sessions matched'}
            </span>
          </div>
        </Surface>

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
  const paged = trainers.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="bg-[#F7F8FA]">
      <PageHero
        kicker={locale === 'vi' ? 'ĐỘI NGŨ CHUYÊN GIA' : 'COACHING ROSTER'}
        title={
          locale === 'vi'
            ? `${db.trainers.length} Huấn luyện viên chứng nhận đa bộ môn.`
            : `${db.trainers.length} Certified Multi-Discipline Coaches.`
        }
        subtitle={
          locale === 'vi'
            ? 'Mỗi huấn luyện viên đều có chứng chỉ chuyên môn và khung giờ làm việc đồng bộ với bộ máy kiểm tra xung đột lịch.'
            : 'Every coach carries discipline certifications and structured availability integrated directly into conflict-free scheduling.'
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10 space-y-6">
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
          <Button variant="solar" onClick={() => navigate('/member/appointments')}>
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
                  <Button size="sm" variant="outline" onClick={() => navigate(`/member/classes/${s.id}`)}>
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

  const plans = useMemo(() => {
    return db.plans.filter((plan) => {
      if (modeFilter === 'ALL') return true;
      const pv = plan.versions.find((v) => v.id === plan.currentVersionId) ?? plan.versions[0];
      return pv.entitlements.some((e) => e.deliveryModes.includes(modeFilter));
    });
  }, [db.plans, modeFilter]);

  return (
    <div className="bg-[#F7F8FA]">
      <PageHero
        kicker={locale === 'vi' ? 'BẢNG GIÁ & QUYỀN LỢI GÓI HỘI VIÊN' : 'MEMBERSHIP PLANS'}
        title={
          locale === 'vi'
            ? `${db.plans.length} Gói hội viên minh bạch theo phiên bản — Bảo toàn quyền lợi.`
            : `${db.plans.length} Versioned Membership Plans — Protected Terms.`
        }
        subtitle={
          locale === 'vi'
            ? 'Mỗi gói bạn mua đều lưu bản chụp phiên bản quyền lợi và chính sách riêng (PlanVersion). Mọi nâng cấp giá hoặc số buổi sau này không làm thay đổi quyền lợi hội viên đã mua.'
            : 'Every purchase locks an immutable PlanVersion snapshot. Future price or credit revisions never alter existing active memberships.'
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10 space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            activeId={modeFilter}
            onChange={(id) => setModeFilter(id as typeof modeFilter)}
            items={[
              { id: 'ALL', label: locale === 'vi' ? 'Tất cả gói' : 'All Plans', count: db.plans.length },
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
                    <span className="font-mono-tabular text-xs uppercase text-[#858A93]">
                      {plan.code} · v{pv.versionNumber}
                    </span>
                    {plan.badgeText && (
                      <span className="px-2 py-0.5 rounded bg-[#FFD43B] text-[#17181C] text-[10px] font-bold">
                        {plan.badgeText}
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
                          ? `Hủy ≥${pv.policy.cancellationDeadlineHours}h · Bảo lưu tối đa ${pv.policy.maxFreezeDays}d`
                          : `Free cancel ≥${pv.policy.cancellationDeadlineHours}h · Max ${pv.policy.maxFreezeDays}d freeze`}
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

        {/* Comparison Matrix Table */}
        <Surface className="overflow-x-auto">
          <div className="px-5 py-4 border-b border-[#E9EAEE]">
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? `Bảng So sánh Thông số ${db.plans.length} Gói Hội viên` : `${db.plans.length}-Plan Comparison Matrix`}
            </h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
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
              {db.plans.map((p) => {
                const pv = p.versions.find((v) => v.id === p.currentVersionId) ?? p.versions[0];
                return (
                  <tr key={p.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-bold text-[#17181C]">{locale === 'vi' ? p.nameVi : p.nameEn}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {p.code} · v{pv.versionNumber}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">{pv.durationDays} {locale === 'vi' ? 'ngày' : 'days'}</td>
                    <td className="py-3 px-4">
                      {pv.entitlements.map((e) => (locale === 'vi' ? e.labelVi : e.labelEn)).join(' + ')}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">
                      ≥{pv.policy.cancellationDeadlineHours}h · {pv.policy.maxFreezeDays}d
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-extrabold text-[#17181C]">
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
      <PageHero
        kicker={locale === 'vi' ? 'KHÔNG GIAN KIẾN TRÚC & THIẾT BỊ' : 'SPATIAL ARCHITECTURE'}
        title={locale === 'vi' ? 'Khám phá 5 phân khu 3D / 2D thời gian thực.' : 'Explore all 5 training zones in 3D & 2D.'}
        subtitle={
          locale === 'vi'
            ? 'Tương tác trực tiếp trên mô hình 3D Three.js hoặc mặt bằng 2D để xem tình trạng từng máy Pilates Reformer và lịch lớp hiện tại.'
            : 'Orbit our live Three.js architectural twin or switch to the 2D floorplan to inspect live machine readiness and session capacity.'
        }
        cta={
          <Button variant="solar" onClick={() => navigate('/trial')}>
            {locale === 'vi' ? 'Đặt lịch tham quan & tập thử' : 'Book Studio Tour & Trial'}
          </Button>
        }
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10">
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
      <PageHero
        kicker={locale === 'vi' ? 'TRẢI NGHIỆM MIỄN PHÍ 01 BUỔI' : 'COMPLIMENTARY TRIAL'}
        title={locale === 'vi' ? 'Đăng ký tập thử tại KINETIQ.' : 'Book your first session at KINETIQ.'}
        subtitle={
          locale === 'vi'
            ? 'Yêu cầu của bạn được ghi nhận ngay vào hệ thống CRM dùng chung của lễ tân để xếp lịch lớp phù hợp trong ngày.'
            : 'Your submission flows directly into our live Reception CRM so our front-desk team can confirm your trial slot immediately.'
        }
      />
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <Surface className="p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Quy trình sau khi gửi đăng ký' : 'What happens next'}
            </h2>
            <ol className="space-y-3 text-xs text-[#686D76]">
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">01.</span>
                <span>
                  {locale === 'vi'
                    ? 'Hồ sơ Lead ở trạng thái NEW xuất hiện ngay trên bàn làm việc Lễ tân & Quản lý.'
                    : 'A NEW Lead record appears immediately in Reception and Management CRM.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">02.</span>
                <span>
                  {locale === 'vi'
                    ? 'Lễ tân liên hệ xác nhận khung giờ và chuyển đổi sang tài khoản Hội viên chính thức.'
                    : 'Reception schedules your trial and converts your lead cleanly with duplicate prevention.'}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono-tabular font-bold text-[#17181C]">03.</span>
                <span>
                  {locale === 'vi'
                    ? 'Nhận thẻ QR định danh và bắt đầu trải nghiệm đầy đủ 5 phân khu.'
                    : 'Receive your digital QR pass and explore all 5 disciplines.'}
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
      <PageHero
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
                  {locale === 'vi' ? 'Địa chỉ (Mô phỏng trình diễn)' : 'Studio Address (Demo)'}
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
                <p className="font-mono-tabular text-xs text-[#686D76]">1900 6888 (Demo)</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#17181C] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#17181C]">Email</p>
                <p className="font-mono-tabular text-xs text-[#686D76]">hello@kinetiq.demo</p>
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
      aVi: `Hủy trước ít nhất ${db.settings.cancellationDeadlineHours} giờ trước giờ lớp bắt đầu được hoàn 100% lượt về CreditBucket. Hủy trong vòng ${db.settings.cancellationDeadlineHours} giờ sẽ khấu trừ 1 lượt theo quy định giữ chỗ công bằng.`,
      aEn: `Cancelling at least ${db.settings.cancellationDeadlineHours}h prior restores your reserved credit. Late cancellations within ${db.settings.cancellationDeadlineHours}h forfeit the credit.`,
    },
    {
      cat: 'BOOKING',
      qVi: 'Khi vào Danh sách chờ (Waitlist), tôi có bị trừ lượt không?',
      qEn: 'Does joining the waitlist deduct credits?',
      aVi: `Không. Tham gia hàng chờ không khấu trừ hay giữ trước lượt tập. Bạn chỉ bị giữ 1 lượt khi có chỗ trống và bạn bấm Chấp nhận Đề nghị (Offer ${db.settings.waitlistOfferDurationMinutes} phút).`,
      aEn: `No. Credits are reserved only when you accept an active ${db.settings.waitlistOfferDurationMinutes}-minute Waitlist Offer.`,
    },
    {
      cat: 'BOOKING',
      qVi: 'Điều gì xảy ra nếu tôi bỏ lỡ Offer 30 phút từ Danh sách chờ?',
      qEn: 'What happens if a 30-minute waitlist offer expires?',
      aVi: 'Khi quá hạn 30 phút, BookingHold tự động hết hiệu lực và chỗ trống được luân chuyển ngay cho học viên xếp hàng kế tiếp mà không trừ lượt của bạn.',
      aEn: 'Once the 30-minute hold expires, the system automatically releases the hold and offers the spot to the next queued member with zero penalty.',
    },
    {
      cat: 'EQUIPMENT',
      qVi: 'Nếu máy Pilates Reformer bảo trì thì sức chứa lớp xử lý thế nào?',
      qEn: 'What happens if a Pilates Reformer enters maintenance?',
      aVi: 'Sức chứa hiệu dụng (Effective Capacity) được tính theo số máy OPERATIONAL thực tế. Các booking đã đặt sẽ tự động chuyển sang máy dự phòng nếu còn, hoặc Quản lý xử lý hoàn 100% lượt.',
      aEn: 'Effective capacity recalculates from operational machines; impacted bookings are auto-reassigned to spare units or protected with 100% credit release.',
    },
    {
      cat: 'EQUIPMENT',
      qVi: 'Tôi có được chọn đúng mã máy Reformer (REF-01..REF-08) không?',
      qEn: 'How are Reformer stations (REF-01..REF-08) allocated?',
      aVi: 'Hệ thống tự động khóa chính xác một mã máy OPERATIONAL cho mỗi booking Pilates Reformer và hiển thị rõ mã máy trên vé đặt chỗ của bạn cũng như bản đồ 3D/2D.',
      aEn: 'Each confirmed Pilates Reformer booking locks an available operational machine code visible on your booking pass and the 3D/2D spatial twin.',
    },
    {
      cat: 'BOOKING',
      qVi: 'Check-in ở lễ tân và Điểm danh lớp của HLV khác nhau thế nào?',
      qEn: 'How do Reception Check-In and Trainer Attendance differ?',
      aVi: 'Check-in lễ tân (QR/thủ công) xác nhận quyền vào tòa nhà và tính công suất thực tế. Lượt tập lớp nhóm chỉ tiêu thụ (CONSUME) 1 lần duy nhất khi HLV điểm danh Có mặt.',
      aEn: 'Reception check-in verifies facility entry and occupancy. Group-class credits are consumed exactly once when the trainer marks Present.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Nếu trung tâm tăng giá hoặc sửa số buổi của gói tập sau khi tôi mua thì sao?',
      qEn: 'What happens if a plan changes price or credits after I buy it?',
      aVi: 'Quyền lợi của bạn hoàn toàn không thay đổi. Mỗi giao dịch mua khóa chặt một PlanVersion và PolicySnapshot bất biến; thay đổi mới chỉ tạo phiên bản v2 cho khách mua sau.',
      aEn: 'Your active plan never changes. Every purchase snapshots an immutable PlanVersion & PolicySnapshot; revisions create a new version for future buyers.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Tôi có thể giữ đồng thời nhiều gói hội viên khác nhau không?',
      qEn: 'Can I hold multiple active memberships simultaneously?',
      aVi: 'Có. Ví dụ bạn có thể sở hữu All Access (Gym + Yoga/Dance) đồng thời với Pilates Reformer 8. Khi đặt lớp, hệ thống tự động chọn đúng CreditBucket phù hợp hoặc cho phép bạn chọn nguồn lượt.',
      aEn: 'Yes. For example, you can hold All Access alongside Pilates Reformer 8. At booking time, the system matches eligible buckets cleanly.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Bảo lưu gói (Freeze) hoạt động như thế nào?',
      qEn: 'How does membership freeze and resume work?',
      aVi: 'Khi bảo lưu, các đặt chỗ tương lai thuộc gói đó sẽ được giải phóng để nhường suất. Khi kích hoạt lại, hạn dùng gói và các CreditBucket tự động được cộng thêm đúng số ngày đã bảo lưu.',
      aEn: 'Freezing pauses the membership and releases future bookings. Resuming automatically extends membership and bucket validity by the frozen days.',
    },
    {
      cat: 'BILLING',
      qVi: 'Các phương thức thanh toán được hỗ trợ tại KINETIQ là gì?',
      qEn: 'Which payment channels are supported at KINETIQ?',
      aVi: 'Cổng thanh toán hỗ trợ VietQR chuyển khoản ngân hàng 24/7, Thẻ quốc tế / VNPAY kèm xác thực OTP 3D-Secure, và thu tiền mặt/POS trực tiếp tại quầy lễ tân.',
      aEn: 'Checkout supports VietQR instant bank transfer, Card/VNPAY with 3DS OTP verification, and front-desk Counter Cash POS.',
    },
    {
      cat: 'BILLING',
      qVi: 'Thanh toán thất bại có làm phát sinh lượt tập nhầm không?',
      qEn: 'Can a failed payment accidentally activate credits?',
      aVi: 'Không. Giao dịch thất bại chỉ ghi nhận Invoice FAILED và Membership ở trạng thái PENDING_PAYMENT, tuyệt đối phát hành 0 CreditBucket.',
      aEn: 'Never. Declined payments log a FAILED invoice and keep the membership in PENDING_PAYMENT with zero credits issued.',
    },
    {
      cat: 'BILLING',
      qVi: 'Quy định hoàn tiền và phê duyệt kế toán được kiểm soát ra sao?',
      qEn: 'How are refunds capped and audited?',
      aVi: 'Kế toán chỉ được hoàn tiền tối đa bằng số tiền thực thu còn lại (Collected - Prior Refunds), bắt buộc có lý do và phê duyệt kèm bản ghi hoàn tiền bất biến.',
      aEn: 'Refunds are strictly capped at remaining net collected funds, require an explicit reason and approval record, and remain immutable.',
    },
    {
      cat: 'MEMBERSHIP',
      qVi: 'Tôi có thể đặt lịch PT 1-1 cùng huấn luyện viên yêu thích không?',
      qEn: 'Can I book private 1-on-1 Personal Training appointments?',
      aVi: 'Có. Với gói PT-1ON1-10 hoặc PIL-PRO-16, bạn chọn trực tiếp bộ môn, HLV và khung giờ trống; bộ máy xung đột sẽ xác nhận HLV chưa trùng lịch lớp trước khi giữ chỗ.',
      aEn: 'Yes. With PT-1ON1-10 or PIL-PRO-16, pick your coach and time slot; the conflict engine verifies trainer availability atomically.',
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
      <PageHero
        kicker="FAQ"
        title={locale === 'vi' ? `Câu hỏi thường gặp (${filtered.length})` : `Frequently Asked Questions (${filtered.length})`}
        subtitle={
          locale === 'vi'
            ? 'Giải đáp đầy đủ quy tắc đặt lịch, sổ cái lượt tập, bảo trì thiết bị, thanh toán và hoàn tiền.'
            : 'Comprehensive guide to bookings, credit ledgers, equipment readiness, checkout, and refunds.'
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
                      {item.cat}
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
      bodyVi: `Mốc hủy đúng hạn là ${db.settings.cancellationDeadlineHours} giờ trước giờ bắt đầu. Hủy trước mốc này giải phóng CreditReservation và hoàn availableCredits. Hủy sau mốc này chuyển sang CANCELLED_LATE và khấu trừ lượt (FORFEIT). Lớp bị trung tâm hủy (CANCELLED_BY_CENTER) luôn hoàn trả 100% lượt và ưu tiên gửi thông báo đến toàn bộ học viên.`,
      bodyEn: `Timely cancellation cutoff is ${db.settings.cancellationDeadlineHours}h before session start. Earlier cancellations release the reservation back to availableCredits; later cancellations transition to CANCELLED_LATE with credit forfeiture. Center-cancelled sessions always restore 100% credits.`,
    },
    {
      num: '02',
      titleVi: 'Cửa sổ Điểm danh & Chính sách No-show',
      titleEn: 'Attendance Window & No-Show Finalization',
      bodyVi: `Cửa sổ điểm danh cho Huấn luyện viên mở trước giờ bắt đầu ${db.settings.attendanceOpenBeforeMinutes} phút. Nếu học viên vắng không báo trước, trạng thái NO_SHOW chỉ được chốt tối thiểu sau giờ bắt đầu ${db.settings.noShowFinalizeAfterMinutes} phút và áp dụng khấu trừ 1 lượt đặt trước.`,
      bodyEn: `Trainer attendance opens ${db.settings.attendanceOpenBeforeMinutes}m prior to start. Unattended bookings can only be finalized as NO_SHOW at least ${db.settings.noShowFinalizeAfterMinutes}m after start, forfeiting 1 reserved credit.`,
    },
    {
      num: '03',
      titleVi: 'Bất biến Phiên bản Gói & Bảo lưu Thẻ',
      titleEn: 'Immutable PlanVersion & Membership Freeze',
      bodyVi: 'Mỗi gói hội viên khi thanh toán thành công đều lưu bản chụp PlanVersion và PolicySnapshot riêng. Khi bảo lưu (FROZEN), các booking tương lai thuộc gói đó được giải phóng tự động; khi mở lại (RESUME), hạn dùng gói và toàn bộ CreditBucket được gia hạn thêm đúng số ngày bảo lưu.',
      bodyEn: 'Every paid membership locks an immutable PlanVersion & PolicySnapshot. Freezing releases upcoming bookings; resuming automatically extends membership and bucket validity by frozen days.',
    },
    {
      num: '04',
      titleVi: 'Quản trị Sức chứa & Bảo trì Thiết bị Trực tiếp',
      titleEn: 'Live Equipment Readiness & Capacity Capping',
      bodyVi: 'Các lớp phụ thuộc máy chuyên dụng (như Pilates Reformer REF-01..REF-08) tính sức chứa hiệu dụng dựa trên tổng số thiết bị OPERATIONAL. Nếu một thiết bị chuyển sang UNDER_MAINTENANCE, hệ thống tự điều chuyển sang máy dự phòng hoặc mở Case để Quản lý giải quyết minh bạch.',
      bodyEn: 'Equipment-dependent classes calculate effective capacity directly from OPERATIONAL units. Maintenance events trigger spare-unit auto-reassignment or manager impact resolution.',
    },
    {
      num: '05',
      titleVi: 'Thanh toán Điện tử, Hóa đơn & Giới hạn Hoàn tiền',
      titleEn: 'Checkout Verification & Capped Refunds',
      bodyVi: 'Gói chỉ chuyển ACTIVE và cấp CreditBucket sau khi cổng thanh toán xác nhận SUCCEEDED. Mọi yêu cầu hoàn tiền đều bị chặn cứng ở mức tiền thực thu còn lại (Collected - Refunded), bắt buộc ghi nhận lý do và mã phê duyệt kế toán.',
      bodyEn: 'Memberships only activate upon verified SUCCEEDED payment. Refunds are strictly capped at remaining net collected funds with mandatory reason and approval attribution.',
    },
    {
      num: '06',
      titleVi: 'Check-in QR Vật lý & Chặn Check-in Trùng lặp',
      titleEn: 'QR Facility Entry & Duplicate Check-In Guard',
      bodyVi: 'Hội viên cần có ít nhất một gói ACTIVE còn hạn để Check-in vào khu tập luyện. Hệ thống chặn quét trùng khi đang IN_FACILITY và tách bạch rõ việc vào tòa nhà với việc tiêu thụ lượt lớp nhóm.',
      bodyEn: 'Entry requires at least one valid ACTIVE membership. Duplicate scans while IN_FACILITY are blocked, and building entry never double-consumes group class credits.',
    },
    {
      num: '07',
      titleVi: 'Quy chuẩn Lịch hẹn Huấn luyện Cá nhân 1-1',
      titleEn: '1-on-1 Personal Training Scheduling Protocol',
      bodyVi: 'Mỗi lịch hẹn PT 1-1 kiểm tra đồng thời xung đột lịch dạy của HLV (kể cả khoảng nghỉ vệ sinh/chuyển ca) và số dư lượt APPOINTMENT trong CreditBucket trước khi xác nhận.',
      bodyEn: 'Private PT appointments validate trainer conflicts (including cleaning buffers) and APPOINTMENT credit balance atomically.',
    },
    {
      num: '08',
      titleVi: 'Phân quyền RBAC & Cô lập Không gian Vai trò',
      titleEn: 'RBAC Enforcement & Strict Portal Isolation',
      bodyVi: 'Mỗi vai trò (Hội viên, Lễ tân, Huấn luyện viên, Kế toán, Quản lý, Quản trị hệ thống) chỉ được phép truy cập cổng nghiệp vụ tương ứng và được kiểm tra quyền ở cả tầng giao diện lẫn Service Gateway.',
      bodyEn: 'All 7 roles are strictly isolated to their respective workspace portals with dual enforcement across route guards and the Service Gateway.',
    },
  ];

  const slaRows = [
    { kVi: 'Mốc hủy lớp hoàn 100% lượt', kEn: 'Timely Cancellation Cutoff', v: `≥ ${db.settings.cancellationDeadlineHours} giờ / hours` },
    { kVi: 'Thời hạn xác nhận Offer Danh sách chờ', kEn: 'Waitlist Offer Window', v: `${db.settings.waitlistOfferDurationMinutes} phút / minutes` },
    { kVi: 'Mở cửa sổ điểm danh trước giờ lớp', kEn: 'Attendance Window Open', v: `-${db.settings.attendanceOpenBeforeMinutes} phút / minutes` },
    { kVi: 'Mốc tối thiểu chốt No-show sau giờ bắt đầu', kEn: 'No-Show Finalize Grace', v: `+${db.settings.noShowFinalizeAfterMinutes} phút / minutes` },
    { kVi: 'Giờ mở cửa tổ hợp KINETIQ', kEn: 'Facility Operating Hours', v: `${db.settings.openHour} – ${db.settings.closeHour} (${db.settings.timezone})` },
  ];

  return (
    <div className="bg-[#F7F8FA]">
      <PageHero
        kicker={locale === 'vi' ? 'CHÍNH SÁCH & QUY ĐỊNH TRUNG TÂM' : 'CENTER POLICIES & SLA'}
        title={locale === 'vi' ? '8 Nhóm Quy định Vận hành & Cam kết SLA' : '8 Core Operational Policies & SLA Commitments'}
        subtitle={
          locale === 'vi'
            ? 'Áp dụng nhất quán trên toàn bộ hệ thống KINETIQ từ Cổng hội viên đến Bàn lễ tân, Kế toán và Quản lý.'
            : 'Enforced identically across Member Portal, Front Desk, Finance, Trainer, and Management boundaries.'
        }
      />

      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-10 space-y-8">
        <Surface className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EAEE] bg-white">
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Bảng Tham số Quy tắc Đang Áp dụng (Live Settings)' : 'Active System Policy Parameters'}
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
