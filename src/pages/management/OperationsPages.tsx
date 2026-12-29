import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  checkScheduleConflicts,
  computeEffectiveSessionCapacity,
} from '../../domains/scheduling/conflicts';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  addDaysIso,
  addMinutesIso,
  buildVnIso,
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTime,
  getVnDateKey,
  getVnDayOfWeek,
  getVnTimeHm,
  parseMs,
} from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { formatEquipmentLabel } from '../../shared/i18n/displayFormatters';
import { translateStatus } from '../../shared/i18n/translations';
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
import { FacilitySpatialViewer } from '../../widgets/facility-viewer/FacilitySpatialViewer';

// ===========================================================================
// 1. MULTI-RESOURCE SCHEDULE CALENDAR + SESSION / SERIES BUILDER (DEMO-10)
// ===========================================================================
export const ScheduleCalendarPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [viewMode, setViewMode] = useState<'LIST' | 'WEEK'>('LIST');
  const [timeHorizon, setTimeHorizon] = useState<'UPCOMING' | 'ALL'>('UPCOMING');
  const [discFilter, setDiscFilter] = useState('ALL');
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [createOpen, setCreateOpen] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);

  // Single Session Form
  const [srvId, setSrvId] = useState(db.services.find((s) => s.deliveryMode === 'GROUP_CLASS')?.id ?? 'srv_pilates_ref_group');
  const [areaId, setAreaId] = useState('area_pilates');
  const [trainerId, setTrainerId] = useState('trn_01');
  const [dateStr, setDateStr] = useState(getVnDateKey(db.demoClockIso));
  const [timeStr, setTimeStr] = useState('18:00');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Recurring Series Form
  const [weeksCount, setWeeksCount] = useState('4');
  const [weekdays, setWeekdays] = useState<number[]>([2, 4]);

  const selectedSrv = db.services.find((s) => s.id === srvId) ?? db.services[0];
  const candidateStart = buildVnIso(dateStr, timeStr);
  const candidateEnd = addMinutesIso(candidateStart, selectedSrv.durationMinutes);

  const liveConflict = useMemo(() => {
    return checkScheduleConflicts(db, {
      disciplineId: selectedSrv.disciplineId,
      areaId,
      trainerId,
      startTime: candidateStart,
      endTime: candidateEnd,
      cleaningBufferMinutes: selectedSrv.cleaningBufferMinutes,
      configuredCapacity: selectedSrv.defaultCapacity,
      requiredEquipmentType: selectedSrv.requiresEquipmentType,
    });
  }, [db, selectedSrv, areaId, trainerId, candidateStart, candidateEnd]);

  const seriesPreview = useMemo(() => {
    const weeks = Math.max(1, Math.min(12, Number(weeksCount) || 1));
    const totalDays = weeks * 7;
    const out: Array<{ dateKey: string; startIso: string; conflict: string | null }> = [];
    for (let offset = 0; offset < totalDays && out.length < 24; offset += 1) {
      const iso = addDaysIso(buildVnIso(dateStr, timeStr), offset);
      const dow = getVnDayOfWeek(iso);
      if (!weekdays.includes(dow)) continue;
      const endIso = addMinutesIso(iso, selectedSrv.durationMinutes);
      const chk = checkScheduleConflicts(db, {
        disciplineId: selectedSrv.disciplineId,
        areaId,
        trainerId,
        startTime: iso,
        endTime: endIso,
        cleaningBufferMinutes: selectedSrv.cleaningBufferMinutes,
        configuredCapacity: selectedSrv.defaultCapacity,
        requiredEquipmentType: selectedSrv.requiresEquipmentType,
      });
      out.push({
        dateKey: getVnDateKey(iso),
        startIso: iso,
        conflict: chk.hasConflict ? chk.conflicts[0][locale === 'vi' ? 'messageVi' : 'messageEn'] : null,
      });
    }
    return out;
  }, [areaId, dateStr, db, locale, selectedSrv, timeStr, trainerId, weekdays, weeksCount]);

  const sessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStartMs = parseMs(buildVnIso(getVnDateKey(db.demoClockIso), '00:00'));
    return db.sessions
      .filter((s) => {
        if (timeHorizon === 'UPCOMING' && parseMs(s.endTime) < todayStartMs) return false;
        if (discFilter !== 'ALL' && s.disciplineId !== discFilter) return false;
        if (areaFilter !== 'ALL' && s.areaId !== areaFilter) return false;
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (!q) return true;
        const tr = db.trainers.find((t) => t.id === s.trainerId);
        return (
          s.titleVi.toLowerCase().includes(q) ||
          s.titleEn.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          (tr?.fullName.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime));
  }, [db.sessions, db.trainers, db.demoClockIso, timeHorizon, discFilter, areaFilter, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(sessions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedSessions = sessions.slice((safePage - 1) * pageSize, safePage * pageSize);
  const upcomingSlice = sessions.filter(
    (s) => parseMs(s.endTime) >= parseMs(db.demoClockIso) - 86_400_000,
  );

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      const ses = serviceGateway.createSession(account, {
        serviceId: srvId,
        areaId,
        trainerId,
        startTime: candidateStart,
        publishImmediately: true,
      });
      setCreateOpen(false);
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã tạo buổi tập mới' : 'Session created',
        detail: locale === 'vi' ? ses.titleVi : ses.titleEn,
      });
    } catch (err) {
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleCreateSeries = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (weekdays.length === 0) {
      setErrMsg(locale === 'vi' ? 'Vui lòng chọn ít nhất 1 thứ trong tuần.' : 'Select at least one weekday.');
      return;
    }
    try {
      const res = serviceGateway.createRecurringSeries(account, {
        serviceId: srvId,
        areaId,
        trainerId,
        weekdays,
        startTimeLocal: timeStr,
        effectiveFromDate: dateStr,
        weeksCount: Number(weeksCount),
        skipConflicts: true,
      });
      setSeriesOpen(false);
      pushToast({
        kind: 'success',
        title:
          locale === 'vi'
            ? `Đã tạo chuỗi định kỳ (${res.createdSessions.length} buổi)`
            : `Recurring series created (${res.createdSessions.length} sessions)`,
        detail:
          res.skippedDates && res.skippedDates.length > 0
            ? locale === 'vi'
              ? `Đã bỏ qua ${res.skippedDates.length} ngày trùng lịch: ${res.skippedDates.slice(0, 3).join(', ')}`
              : `Skipped ${res.skippedDates.length} conflicting date(s): ${res.skippedDates.slice(0, 3).join(', ')}`
            : undefined,
      });
    } catch (err) {
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        overline={locale === 'vi' ? 'ĐIỀU PHỐI LỚP TẬP' : 'CLASS OPERATIONS'}
        title={locale === 'vi' ? 'Lịch tập và điều phối lớp' : 'Class Scheduling & Coordination'}
        subtitle={
          locale === 'vi'
            ? 'Kiểm soát sức chứa phòng, bằng cấp & ca làm HLV, thời gian vệ sinh và thiết bị khả dụng.'
            : 'Coordinates studio capacity, trainer availability, turnaround buffers, and equipment status.'
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setSeriesOpen(true)}>
              {locale === 'vi' ? '+ Tạo chuỗi định kỳ' : '+ Recurring Series'}
            </Button>
            <Button variant="solar" onClick={() => setCreateOpen(true)}>
              {locale === 'vi' ? '+ Tạo buổi tập mới' : '+ New Session'}
            </Button>
          </>
        }
      />

      <FilterBar
        activeFilterCount={
          (search.trim() ? 1 : 0) +
          (discFilter !== 'ALL' ? 1 : 0) +
          (areaFilter !== 'ALL' ? 1 : 0) +
          (statusFilter !== 'ALL' ? 1 : 0) +
          (timeHorizon !== 'UPCOMING' ? 1 : 0)
        }
        onResetFilters={() => {
          setSearch('');
          setDiscFilter('ALL');
          setAreaFilter('ALL');
          setStatusFilter('ALL');
          setTimeHorizon('UPCOMING');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          locale === 'vi' ? `${sessions.length} buổi` : `${sessions.length} sessions`
        }
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
              <button
                type="button"
                onClick={() => {
                  setTimeHorizon('UPCOMING');
                  setPage(1);
                }}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  timeHorizon === 'UPCOMING' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
                }`}
              >
                {locale === 'vi' ? 'Hôm nay & Tới' : 'Upcoming'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimeHorizon('ALL');
                  setPage(1);
                }}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  timeHorizon === 'ALL' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
                }`}
              >
                {locale === 'vi' ? 'Lịch sử' : 'All History'}
              </button>
            </div>
            <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
              <button
                type="button"
                onClick={() => setViewMode('LIST')}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  viewMode === 'LIST' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
                }`}
              >
                {locale === 'vi' ? 'Danh sách' : 'List'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('WEEK')}
                className={`h-8 px-2.5 rounded-[7px] text-xs font-semibold cursor-pointer ${
                  viewMode === 'WEEK' ? 'bg-white text-[#17181C]' : 'text-[#686D76]'
                }`}
              >
                {locale === 'vi' ? 'Theo khu' : 'Zones'}
              </button>
            </div>
          </div>
        }
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm lớp, HLV...' : 'Search session, coach...'}
          className="w-full sm:w-36 xl:w-40"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo bộ môn' : 'Filter by discipline'}
          value={discFilter}
          onChange={(v) => {
            setDiscFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-32 xl:w-36"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Mọi bộ môn' : 'All disciplines' },
            ...db.disciplines.map((d) => ({
              value: d.id,
              label: locale === 'vi' ? d.nameVi : d.nameEn,
            })),
          ]}
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo khu vực' : 'Filter by area'}
          value={areaFilter}
          onChange={(v) => {
            setAreaFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-32 xl:w-36"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Mọi khu vực' : 'All areas' },
            ...db.areas.map((a) => ({
              value: a.id,
              label: locale === 'vi' ? a.nameVi : a.nameEn,
            })),
          ]}
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Lọc theo trạng thái' : 'Filter by status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-36 xl:w-44"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Mọi trạng thái' : 'All statuses' },
            { value: 'PUBLISHED', label: translateStatus('PUBLISHED', locale) },
            { value: 'COMPLETED', label: translateStatus('COMPLETED', locale) },
            { value: 'CANCELLED', label: translateStatus('CANCELLED', locale) },
          ]}
        />
      </FilterBar>

      {viewMode === 'LIST' ? (
        pagedSessions.length === 0 ? (
          <EmptyState title={locale === 'vi' ? 'Không có buổi tập nào khớp bộ lọc' : 'No sessions match filter'} />
        ) : (
          <Surface className="p-4 space-y-2">
            <div className="divide-y divide-[#E9EAEE]">
              {pagedSessions.map((s) => {
                const area = db.areas.find((a) => a.id === s.areaId);
                const trainer = db.trainers.find((t) => t.id === s.trainerId);
                const cap = computeEffectiveSessionCapacity(db, s);
                return (
                  <div key={s.id} className="py-4 first:pt-1 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={s.status} locale={locale} />
                        <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                          {formatDisplayDate(s.startTime, locale)} · {formatDisplayTime(s.startTime)}–
                          {formatDisplayTime(s.endTime)}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#686D76]">{s.id}</span>
                      </div>
                      <p className="text-sm font-bold text-[#17181C]">
                        {locale === 'vi' ? s.titleVi : s.titleEn}
                      </p>
                      <p className="text-xs text-[#686D76]">
                        {locale === 'vi' ? area?.nameVi : area?.nameEn} · HLV: {trainer?.fullName}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                        {cap.confirmedBookings}/{cap.effectiveCapacity}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => navigate(`/management/sessions/${s.id}`)}>
                        {locale === 'vi' ? 'Chi tiết' : 'Manage'}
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
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {db.areas.map((area) => {
            const areaSessions = upcomingSlice.filter((s) => s.areaId === area.id).slice(0, 6);
            return (
              <Surface key={area.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[#E9EAEE] pb-2">
                  <h3 className="text-sm font-bold text-[#17181C]">
                    {locale === 'vi' ? area.nameVi : area.nameEn}
                  </h3>
                  <span className="font-mono-tabular text-xs text-[#686D76]">{area.code}</span>
                </div>
                {areaSessions.length === 0 ? (
                  <p className="text-xs text-[#686D76]">Open Access / No sessions</p>
                ) : (
                  areaSessions.map((s) => (
                    <Link
                      key={s.id}
                      to={`/management/sessions/${s.id}`}
                      className="block p-2.5 rounded-[8px] bg-[#F7F8FA] hover:bg-[#FFF7D6]/60 text-xs"
                    >
                      <p className="font-mono-tabular font-bold">
                        {formatDisplayDate(s.startTime, locale)} {formatDisplayTime(s.startTime)}
                      </p>
                      <p className="font-semibold text-[#17181C] truncate">
                        {locale === 'vi' ? s.titleVi : s.titleEn}
                      </p>
                    </Link>
                  ))
                )}
              </Surface>
            );
          })}
        </div>
      )}

      {/* Create Single Session Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={locale === 'vi' ? 'Tạo buổi tập mới (Kiểm tra xung đột)' : 'Create New Session'}
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          {errMsg && <ErrorState message={errMsg} />}
          <SelectField
            label={locale === 'vi' ? 'Dịch vụ' : 'Service'}
            value={srvId}
            onChange={setSrvId}
            options={db.services.map((s) => ({
              value: s.id,
              label: `${locale === 'vi' ? s.nameVi : s.nameEn} (${s.durationMinutes}m)`,
            }))}
          />
          <SelectField
            label={locale === 'vi' ? 'Phòng / Khu vực' : 'Area / Room'}
            value={areaId}
            onChange={setAreaId}
            options={db.areas.map((a) => ({
              value: a.id,
              label: `${locale === 'vi' ? a.nameVi : a.nameEn} (Cap ${a.capacity})`,
            }))}
          />
          <SelectField
            label={locale === 'vi' ? 'Huấn luyện viên' : 'Trainer'}
            value={trainerId}
            onChange={setTrainerId}
            options={db.trainers.map((t) => ({
              value: t.id,
              label: t.fullName,
            }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label={locale === 'vi' ? 'Ngày' : 'Date'} type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
            <Input label={locale === 'vi' ? 'Giờ bắt đầu' : 'Start Time'} type="time" value={timeStr} onChange={(e) => setTimeStr(e.target.value)} />
          </div>

          <div
            className={`p-3 rounded-[10px] border text-xs ${
              liveConflict.hasConflict
                ? 'bg-[#FDECE9] border-[#B42318]/30 text-[#B42318]'
                : 'bg-[#E8F5EB] border-[#15803D]/25 text-[#15803D]'
            }`}
          >
            {liveConflict.hasConflict ? (
              <div className="space-y-1">
                <p className="font-bold">{locale === 'vi' ? 'Phát hiện xung đột:' : 'Conflict Detected:'}</p>
                {liveConflict.conflicts.map((c, idx) => (
                  <p key={idx}>• {locale === 'vi' ? c.messageVi : c.messageEn}</p>
                ))}
              </div>
            ) : (
              <p>
                {locale === 'vi'
                  ? `Hợp lệ · Sức chứa hiệu dụng dự kiến: ${liveConflict.effectiveCapacity}`
                  : `Conflict-free · Projected effective capacity: ${liveConflict.effectiveCapacity}`}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Lưu & Mở lớp' : 'Publish Session'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Create Recurring Series Modal */}
      <Dialog
        open={seriesOpen}
        onClose={() => setSeriesOpen(false)}
        title={locale === 'vi' ? 'Tạo chuỗi lịch định kỳ' : 'Create Recurring Series'}
      >
        <form onSubmit={handleCreateSeries} className="space-y-4">
          {errMsg && <ErrorState message={errMsg} />}
          <SelectField
            label={locale === 'vi' ? 'Dịch vụ' : 'Service'}
            value={srvId}
            onChange={setSrvId}
            options={db.services.map((s) => ({
              value: s.id,
              label: locale === 'vi' ? s.nameVi : s.nameEn,
            }))}
          />
          <SelectField
            label={locale === 'vi' ? 'Phòng / Khu vực' : 'Area'}
            value={areaId}
            onChange={setAreaId}
            options={db.areas.map((a) => ({
              value: a.id,
              label: locale === 'vi' ? a.nameVi : a.nameEn,
            }))}
          />
          <SelectField
            label={locale === 'vi' ? 'Huấn luyện viên' : 'Trainer'}
            value={trainerId}
            onChange={setTrainerId}
            options={db.trainers.map((t) => ({
              value: t.id,
              label: t.fullName,
            }))}
          />
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#4C5057]">
              {locale === 'vi' ? 'Chọn các thứ trong tuần' : 'Recurring Weekdays'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { val: 1, label: 'T2 / Mon' },
                { val: 2, label: 'T3 / Tue' },
                { val: 3, label: 'T4 / Wed' },
                { val: 4, label: 'T5 / Thu' },
                { val: 5, label: 'T6 / Fri' },
                { val: 6, label: 'T7 / Sat' },
                { val: 0, label: 'CN / Sun' },
              ].map((d) => {
                const active = weekdays.includes(d.val);
                return (
                  <button
                    key={d.val}
                    type="button"
                    onClick={() =>
                      setWeekdays((prev) =>
                        prev.includes(d.val) ? prev.filter((x) => x !== d.val) : [...prev, d.val],
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-[8px] text-xs font-semibold border cursor-pointer ${
                      active
                        ? 'bg-[#17181C] text-white border-[#17181C]'
                        : 'bg-white text-[#4C5057] border-[#E2E4E8]'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label={locale === 'vi' ? 'Từ ngày' : 'Start Date'} type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
            <Input label={locale === 'vi' ? 'Giờ' : 'Time'} type="time" value={timeStr} onChange={(e) => setTimeStr(e.target.value)} />
            <Input label={locale === 'vi' ? 'Số tuần' : 'Weeks'} type="number" min={1} max={12} value={weeksCount} onChange={(e) => setWeeksCount(e.target.value)} />
          </div>
          {seriesPreview.length > 0 && (
            <div className="p-3 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-1.5 text-xs">
              <p className="font-semibold text-[#17181C]">
                {locale === 'vi'
                  ? `Xem trước ${seriesPreview.length} buổi (${seriesPreview.filter((x) => x.conflict).length} buổi có xung đột sẽ bỏ qua)`
                  : `Preview ${seriesPreview.length} occurrences (${seriesPreview.filter((x) => x.conflict).length} conflicts)`}
              </p>
              <div className="max-h-28 overflow-y-auto space-y-1 font-mono-tabular text-[11px]">
                {seriesPreview.map((occ) => (
                  <div key={occ.startIso} className="flex items-center justify-between gap-2">
                    <span>{occ.dateKey} {timeStr}</span>
                    <span className={occ.conflict ? 'text-[#B42318]' : 'text-[#15803D]'}>
                      {occ.conflict ?? 'OK'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSeriesOpen(false)}>
              {locale === 'vi' ? 'Hủy' : 'Cancel'}
            </Button>
            <Button type="submit" variant="solar">
              {locale === 'vi' ? 'Tạo chuỗi buổi tập' : 'Generate Series'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

// ===========================================================================
// 2. SESSION DETAIL (DEMO-04, CAPACITY BREAKDOWN, SUBSTITUTION, CANCEL BY CENTER)
// ===========================================================================
export const SessionDetailPage: React.FC = () => {
  const { id } = useParams();
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const session = db.sessions.find((s) => s.id === id);
  const [newTrainerId, setNewTrainerId] = useState(session?.trainerId ?? 'trn_01');
  const [newAreaId, setNewAreaId] = useState(session?.areaId ?? 'area_pilates');
  const [newDateStr, setNewDateStr] = useState(session ? getVnDateKey(session.startTime) : '');
  const [newTimeStr, setNewTimeStr] = useState(session ? getVnTimeHm(session.startTime) : '');
  const [applyToFutureInSeries, setApplyToFutureInSeries] = useState(false);
  const [confirmAffected, setConfirmAffected] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const proposedStartIso =
    session && newDateStr && newTimeStr
      ? buildVnIso(newDateStr, newTimeStr)
      : (session?.startTime ?? '');
  const dbStateRev = db.bookings.length + db.bookingHolds.length + db.sessions.length;
  const impactPreview = useMemo(() => {
    if (!session) return null;
    void dbStateRev;
    try {
      return serviceGateway.previewSessionModificationImpact(session.id, {
        trainerId: newTrainerId,
        areaId: newAreaId,
        startTime: proposedStartIso !== session.startTime ? proposedStartIso : undefined,
        applyToFutureInSeries,
      });
    } catch {
      return null;
    }
  }, [applyToFutureInSeries, dbStateRev, newAreaId, newTrainerId, proposedStartIso, session]);

  if (!session) return <EmptyState title="Session not found" />;

  const area = db.areas.find((a) => a.id === session.areaId);
  const trainer = db.trainers.find((t) => t.id === session.trainerId);
  const cap = computeEffectiveSessionCapacity(db, session);
  const bookings = db.bookings.filter((b) => b.sessionId === session.id);
  const waitlist = db.waitlistEntries.filter((w) => w.sessionId === session.id);

  return (
    <div className="space-y-6">
      <Link to="/management/schedule" className="text-xs font-semibold text-[#686D76] hover:text-[#17181C]">
        ← {locale === 'vi' ? 'Quay lại Lịch trình' : 'Back to Schedule'}
      </Link>

      <Surface className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <StatusBadge status={session.status} locale={locale} />
              <span className="font-mono-tabular text-xs text-[#686D76]">{session.id}</span>
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#17181C] mt-1">
              {locale === 'vi' ? session.titleVi : session.titleEn}
            </h1>
            <p className="font-mono-tabular text-xs text-[#686D76]">
              {formatDisplayDateTime(session.startTime, locale)} – {formatDisplayTime(session.endTime)} ·{' '}
              {locale === 'vi' ? area?.nameVi : area?.nameEn} · HLV: {trainer?.fullName}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono-tabular text-3xl font-extrabold text-[#17181C]">
              {cap.confirmedBookings}/{cap.effectiveCapacity}
            </p>
            <p className="text-xs text-[#686D76]">
              {locale === 'vi' ? 'Còn trống:' : 'Remaining:'} {cap.remainingSpots}
              {cap.operationalEquipmentCount !== null ? ` · ${cap.operationalEquipmentCount} máy OK` : ''}
            </p>
          </div>
        </div>

        {errMsg && <ErrorState message={errMsg} />}

        <div className="pt-4 border-t border-[#E9EAEE] space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-end">
            <SelectField
              label={locale === 'vi' ? 'Đổi HLV phụ trách' : 'Trainer'}
              value={newTrainerId}
              onChange={(val) => {
                setNewTrainerId(val);
                setConfirmAffected(false);
              }}
              options={db.trainers
                .filter((t) => t.qualifiedDisciplineIds.includes(session.disciplineId))
                .map((t) => ({
                  value: t.id,
                  label: t.fullName,
                }))}
            />
            <SelectField
              label={locale === 'vi' ? 'Đổi Phòng / Khu' : 'Area'}
              value={newAreaId}
              onChange={(val) => {
                setNewAreaId(val);
                setConfirmAffected(false);
              }}
              options={db.areas.map((a) => ({
                value: a.id,
                label: locale === 'vi' ? a.nameVi : a.nameEn,
              }))}
            />
            <Input
              label={locale === 'vi' ? 'Ngày bắt đầu' : 'Start Date'}
              type="date"
              value={newDateStr}
              onChange={(e) => {
                setNewDateStr(e.target.value);
                setConfirmAffected(false);
              }}
            />
            <Input
              label={locale === 'vi' ? 'Giờ bắt đầu' : 'Start Time'}
              type="time"
              value={newTimeStr}
              onChange={(e) => {
                setNewTimeStr(e.target.value);
                setConfirmAffected(false);
              }}
            />
          </div>

          {impactPreview && (
            <div className="p-3.5 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#17181C]">
                  {locale === 'vi'
                    ? `Xem trước tác động (${impactPreview.targetSessionsCount} buổi · ${impactPreview.affectedBookingsCount} booking · ${impactPreview.affectedHoldsCount} offer giữ chỗ)`
                    : `Impact Preview (${impactPreview.targetSessionsCount} session(s) · ${impactPreview.affectedBookingsCount} booking(s) · ${impactPreview.affectedHoldsCount} hold(s))`}
                </p>
                {session.seriesId && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyToFutureInSeries}
                      onChange={(e) => setApplyToFutureInSeries(e.target.checked)}
                    />
                    <span>{locale === 'vi' ? 'Áp dụng các buổi tiếp theo trong chuỗi' : 'Apply to future sessions in series'}</span>
                  </label>
                )}
              </div>
              {impactPreview.conflicts.length > 0 && (
                <p className="text-[#B42318] font-medium">
                  {impactPreview.conflicts.join(' | ')}
                </p>
              )}
              {impactPreview.requiresConfirmation && (
                <label className="flex items-center gap-2 text-[#17181C] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmAffected}
                    onChange={(e) => setConfirmAffected(e.target.checked)}
                  />
                  <span>
                    {locale === 'vi'
                      ? 'Tôi xác nhận thay đổi này sẽ thông báo tới toàn bộ học viên bị ảnh hưởng.'
                      : 'I confirm notifying all affected confirmed bookings and offer holders.'}
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              size="sm"
              variant="carbon"
              disabled={
                Boolean(impactPreview?.conflicts.length) ||
                (Boolean(impactPreview?.requiresConfirmation) && !confirmAffected)
              }
              onClick={() => {
                setErrMsg(null);
                try {
                  serviceGateway.updateSessionWithScope(account, session.id, {
                    trainerId: newTrainerId,
                    areaId: newAreaId,
                    startTime: proposedStartIso !== session.startTime ? proposedStartIso : undefined,
                    applyToFutureInSeries,
                    confirmAffectedMembers: confirmAffected,
                  });
                  pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã cập nhật buổi tập & gửi thông báo' : 'Session updated' });
                } catch (err) {
                  setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                }
              }}
            >
              {locale === 'vi' ? 'Lưu thay đổi buổi tập' : 'Apply Session Update'}
            </Button>

            {session.status === 'PUBLISHED' && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmCancelOpen(true)}
              >
                {locale === 'vi' ? 'Hủy lớp (Hoàn 100% lượt)' : 'Cancel Session (Restore Credits)'}
              </Button>
            )}
          </div>
        </div>
      </Surface>

      <Dialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        title={locale === 'vi' ? 'Xác nhận hủy buổi tập từ Trung tâm' : 'Confirm Center Session Cancellation'}
        subtitle={locale === 'vi' ? session.titleVi : session.titleEn}
      >
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-[10px] bg-[#FDECE9] border border-[#B42318]/25 text-[#B42318]">
            {locale === 'vi'
              ? `Thao tác này sẽ hủy toàn bộ ${cap.confirmedBookings} đặt chỗ đã xác nhận, hoàn lại 100% lượt tập cho học viên và gửi thông báo tự động.`
              : `This will cancel all ${cap.confirmedBookings} confirmed bookings, restore 100% of reserved credits, and notify affected members.`}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmCancelOpen(false)}>
              {locale === 'vi' ? 'Giữ lớp' : 'Keep Session'}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setErrMsg(null);
                try {
                  serviceGateway.cancelSessionByCenter(account, session.id, 'Điều chỉnh vận hành từ Quản lý');
                  setConfirmCancelOpen(false);
                  pushToast({
                    kind: 'warning',
                    title: locale === 'vi' ? 'Đã hủy lớp & hoàn toàn bộ lượt tập' : 'Session cancelled & credits restored',
                  });
                } catch (err) {
                  setConfirmCancelOpen(false);
                  setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
                }
              }}
            >
              {locale === 'vi' ? 'Xác nhận hủy lớp' : 'Confirm Cancel'}
            </Button>
          </div>
        </div>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-7 p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Danh sách đặt chỗ' : 'Session Roster'} ({bookings.length})
          </h2>
          {bookings.length === 0 ? (
            <EmptyState
              title={locale === 'vi' ? 'Chưa có học viên nào đặt lớp này' : 'No member bookings yet'}
            />
          ) : (
          <div className="divide-y divide-[#E9EAEE]">
            {bookings.map((bk) => {
              const m = db.members.find((mem) => mem.id === bk.memberId);
              return (
                <div key={bk.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <Link to={`/management/members/${bk.memberId}`} className="font-semibold hover:underline">
                      {m?.fullName ?? bk.memberId}
                    </Link>
                    <p className="text-[11px] text-[#565B64]">
                      {bk.allocatedEquipmentId ? `${formatEquipmentLabel(db, bk.allocatedEquipmentId, locale)} · ` : ''}
                      {translateStatus(bk.attendanceStatus, locale)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={bk.status} locale={locale} />
                    {(bk.status === 'NO_SHOW' || bk.status === 'EXCUSED_ABSENCE') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          try {
                            serviceGateway.correctBookingAttendance(
                              account,
                              bk.id,
                              'PRESENT',
                              locale === 'vi' ? 'Quản lý hiệu chỉnh điểm danh có kiểm toán' : 'Manager auditable correction',
                            );
                            pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã hiệu chỉnh → Có mặt' : 'Corrected → Present' });
                          } catch (err) {
                            pushToast({
                              kind: 'error',
                              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                            });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Hiệu chỉnh: Có mặt' : 'Correct → Present'}
                      </Button>
                    )}
                    {bk.status === 'ATTENDED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          try {
                            serviceGateway.correctBookingAttendance(
                              account,
                              bk.id,
                              'EXCUSED_ABSENCE',
                              locale === 'vi' ? 'Quản lý hiệu chỉnh điểm danh có kiểm toán' : 'Manager auditable correction',
                            );
                            pushToast({ kind: 'info', title: locale === 'vi' ? 'Đã hiệu chỉnh → Có phép' : 'Corrected → Excused' });
                          } catch (err) {
                            pushToast({
                              kind: 'error',
                              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                            });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Hiệu chỉnh: Có phép' : 'Correct → Excused'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          )}
          {(() => {
            const sesTrials = (db.trialAppointments ?? []).filter((t) => t.sessionId === session.id);
            const sesGuests = (db.guestPasses ?? []).filter((gp) => gp.sessionId === session.id);
            if (sesTrials.length === 0 && sesGuests.length === 0) return null;
            return (
              <div className="pt-3 mt-3 border-t border-[#E9EAEE] space-y-2 text-xs">
                <p className="font-bold text-[#17181C]">
                  {locale === 'vi'
                    ? `Khách tập thử (${sesTrials.length}) & Guest Pass (${sesGuests.length})`
                    : `Trial Visitors (${sesTrials.length}) & Guest Passes (${sesGuests.length})`}
                </p>
                {sesTrials.map((t) => {
                  const lead = db.leads.find((l) => l.id === t.leadId);
                  return (
                    <div key={t.id} className="flex items-center justify-between gap-2 py-1 border-b border-[#F0F1F3]">
                      <span>
                        {locale === 'vi' ? '[Tập thử]' : '[Trial]'} {lead?.fullName ?? t.leadId}
                        {t.allocatedEquipmentId ? ` · ${formatEquipmentLabel(db, t.allocatedEquipmentId, locale)}` : ''}
                      </span>
                      <StatusBadge status={t.status} locale={locale} />
                    </div>
                  );
                })}
                {sesGuests.map((gp) => (
                  <div key={gp.id} className="flex items-center justify-between gap-2 py-1 border-b border-[#F0F1F3]">
                    <span>
                      {locale === 'vi' ? '[Khách mời]' : '[Guest]'} {gp.guestFullName} ({gp.passCode})
                      {gp.allocatedEquipmentId ? ` · ${formatEquipmentLabel(db, gp.allocatedEquipmentId, locale)}` : ''}
                    </span>
                    <StatusBadge status={gp.status} locale={locale} />
                  </div>
                ))}
              </div>
            );
          })()}
        </Surface>

        <Surface className="lg:col-span-5 p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Hàng chờ lớp này' : 'Session Waitlist'} ({waitlist.length})
          </h2>
          {waitlist.length === 0 ? (
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Trống.' : 'Empty.'}</p>
          ) : (
            <div className="divide-y divide-[#E9EAEE]">
              {waitlist.map((w) => {
                const m = db.members.find((mem) => mem.id === w.memberId);
                return (
                  <div key={w.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span>
                      #{w.position} · {m?.fullName ?? w.memberId}
                    </span>
                    <StatusBadge status={w.status} locale={locale} />
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
};

// ===========================================================================
// 3. BOOKINGS & WAITLIST MANAGEMENT
// ===========================================================================
export const BookingsManagementPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.bookings
      .filter((b) => {
        if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
        if (!q) return true;
        const m = db.members.find((mem) => mem.id === b.memberId);
        const s = db.sessions.find((ses) => ses.id === b.sessionId);
        return (
          (m?.fullName.toLowerCase().includes(q) ?? false) ||
          (m?.memberCode.toLowerCase().includes(q) ?? false) ||
          (s?.titleVi.toLowerCase().includes(q) ?? false) ||
          (s?.titleEn.toLowerCase().includes(q) ?? false) ||
          b.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => parseMs(b.bookedAt) - parseMs(a.bookedAt));
  }, [db.bookings, db.members, db.sessions, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        overline="BOOKINGS & RESERVATIONS"
        title={locale === 'vi' ? `Quản lý Đặt chỗ (${db.bookings.length})` : `Bookings (${db.bookings.length})`}
      />

      <FilterBar
        activeFilterCount={(search.trim() ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0)}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('ALL');
          setPage(1);
        }}
        resetLabel={locale === 'vi' ? 'Đặt lại' : 'Reset'}
        resultText={
          locale === 'vi' ? `${rows.length} / ${db.bookings.length} lượt đặt` : `${rows.length} / ${db.bookings.length}`
        }
      >
        <SearchField
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder={locale === 'vi' ? 'Tìm hội viên, mã KNTQ, lớp...' : 'Search member, KNTQ, class...'}
          className="flex-1 min-w-[220px]"
        />
        <SelectField
          ariaLabel={locale === 'vi' ? 'Trạng thái đặt chỗ' : 'Booking Status'}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          className="w-full sm:w-52"
          options={[
            { value: 'ALL', label: locale === 'vi' ? 'Tất cả trạng thái' : 'All statuses' },
            { value: 'CONFIRMED', label: 'CONFIRMED' },
            { value: 'ATTENDED', label: 'ATTENDED' },
            { value: 'NO_SHOW', label: 'NO_SHOW' },
            { value: 'CANCELLED_TIMELY', label: 'CANCELLED_TIMELY' },
            { value: 'CANCELLED_LATE', label: 'CANCELLED_LATE' },
            { value: 'CANCELLED_BY_CENTER', label: 'CANCELLED_BY_CENTER' },
          ]}
        />
      </FilterBar>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Buổi tập' : 'Session'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thiết bị' : 'Equipment'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Thao tác' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.map((bk) => {
                const m = db.members.find((mem) => mem.id === bk.memberId);
                const s = db.sessions.find((ses) => ses.id === bk.sessionId);
                return (
                  <tr key={bk.id}>
                    <td className="py-3 px-4 font-semibold">
                      <Link to={`/management/members/${bk.memberId}`} className="hover:underline">
                        {m?.fullName ?? bk.memberId}
                      </Link>
                      <div className="font-mono-tabular text-[11px] text-[#686D76]">{m?.memberCode}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div>{s ? (locale === 'vi' ? s.titleVi : s.titleEn) : bk.sessionId}</div>
                      <div className="font-mono-tabular text-[11px] text-[#686D76]">
                        {s ? formatDisplayDateTime(s.startTime, locale) : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#494D56]">{bk.allocatedEquipmentId ? formatEquipmentLabel(db, bk.allocatedEquipmentId, locale) : '—'}</td>
                    <td className="py-3 px-4"><StatusBadge status={bk.status} locale={locale} /></td>
                    <td className="py-3 px-4 text-right">
                      {bk.status === 'CONFIRMED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const res = serviceGateway.cancelBooking(account, bk.id, 'Manager cancel');
                            pushToast({ kind: 'info', title: `Cancelled (${res.policyApplied})` });
                          }}
                        >
                          {locale === 'vi' ? 'Hủy' : 'Cancel'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={rows.length}
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      </Surface>
    </div>
  );
};

export const WaitlistManagementPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [offerPage, setOfferPage] = useState(1);
  const [entryPage, setEntryPage] = useState(1);
  const pageSize = 8;

  const offerPages = Math.max(1, Math.ceil(db.waitlistOffers.length / pageSize));
  const pagedOffers = db.waitlistOffers.slice((offerPage - 1) * pageSize, offerPage * pageSize);

  const entryPages = Math.max(1, Math.ceil(db.waitlistEntries.length / pageSize));
  const pagedEntries = db.waitlistEntries.slice((entryPage - 1) * pageSize, entryPage * pageSize);

  return (
    <div className="space-y-6">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Danh sách chờ & Đề nghị giữ chỗ (30 phút)' : 'Waitlist Queues & 30-Min Offers'}
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Đề nghị giữ chỗ (WaitlistOffers)' : 'Active / Expired Offers'} ({db.waitlistOffers.length})
          </h2>
          {db.waitlistOffers.length === 0 ? (
            <EmptyState title={locale === 'vi' ? 'Chưa có offer nào' : 'No waitlist offers yet'} />
          ) : (
            <>
              <div className="divide-y divide-[#E9EAEE]">
                {pagedOffers.map((o) => {
                  const m = db.members.find((mem) => mem.id === o.memberId);
                  const s = db.sessions.find((ses) => ses.id === o.sessionId);
                  return (
                    <div key={o.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold">{m?.fullName ?? o.memberId}</p>
                        <p className="text-[#686D76]">{s ? (locale === 'vi' ? s.titleVi : s.titleEn) : o.sessionId}</p>
                        <p className="font-mono-tabular text-[11px] text-[#686D76]">
                          Expires: {formatDisplayDateTime(o.expiresAt, locale)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={o.status} locale={locale} />
                        {o.status === 'PENDING' && (
                          <Button
                            size="sm"
                            variant="solar"
                            onClick={() => {
                              serviceGateway.acceptWaitlistOffer(account, o.id);
                              pushToast({ kind: 'success', title: 'Offer accepted for member' });
                            }}
                          >
                            Accept
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <Pagination
                page={offerPage}
                totalPages={offerPages}
                onPageChange={setOfferPage}
                totalItems={db.waitlistOffers.length}
                pageSize={pageSize}
              />
            </>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Hàng đợi hiện tại (WaitlistEntries)' : 'Queue Entries'} ({db.waitlistEntries.length})
          </h2>
          <div className="divide-y divide-[#E9EAEE]">
            {pagedEntries.map((w) => {
              const m = db.members.find((mem) => mem.id === w.memberId);
              const s = db.sessions.find((ses) => ses.id === w.sessionId);
              return (
                <div key={w.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold">
                      #{w.position} · {m?.fullName ?? w.memberId}
                    </p>
                    <p className="text-[#686D76]">{s ? (locale === 'vi' ? s.titleVi : s.titleEn) : w.sessionId}</p>
                  </div>
                  <StatusBadge status={w.status} locale={locale} />
                </div>
              );
            })}
          </div>
          <Pagination
            page={entryPage}
            totalPages={entryPages}
            onPageChange={setEntryPage}
            totalItems={db.waitlistEntries.length}
            pageSize={pageSize}
          />
        </Surface>
      </div>
    </div>
  );
};

// ===========================================================================
// 4. FACILITY 3D/2D, ROOMS, EQUIPMENT, MAINTENANCE IMPACT (DEMO-11), ATTENDANCE
// ===========================================================================
export const ManagementFacilityPage: React.FC = () => {
  const locale = useLocale();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Bản sao Không gian Trung tâm (3D & 2D)' : 'Spatial Facility Twin (3D & 2D)'}
        </h1>
        <p className="text-xs text-[#686D76]">
          {locale === 'vi'
            ? 'Giám sát đồng thời 5 phân khu, lịch lớp và từng máy Reformer trong thời gian thực.'
            : 'Monitor all 5 training zones, active sessions, and individual Reformer units.'}
        </p>
      </div>
      <FacilitySpatialViewer managementMode />
    </div>
  );
};

export const RoomsManagementPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  return (
    <div className="space-y-5">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Quản lý 5 Phòng & Phân khu' : 'Rooms & Training Areas'}
      </h1>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {db.areas.map((a) => (
          <Surface key={a.id} className="p-5 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-tabular text-[#686D76]">
              <span>{a.code}</span>
              <span>{a.areaSqm} m²</span>
            </div>
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? a.nameVi : a.nameEn}
            </h2>
            <p className="text-xs text-[#686D76]">{locale === 'vi' ? a.descriptionVi : a.descriptionEn}</p>
            <p className="font-mono-tabular text-xs font-semibold pt-2">
              Cap: {a.capacity} · Exclusive: {a.exclusiveForGroupClass ? 'Yes' : 'Open Access'}
            </p>
          </Surface>
        ))}
      </div>
    </div>
  );
};

export const EquipmentManagementPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.equipment.filter((eq) => {
      if (statusFilter !== 'ALL' && eq.technicalStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        eq.code.toLowerCase().includes(q) ||
        eq.nameVi.toLowerCase().includes(q) ||
        eq.nameEn.toLowerCase().includes(q)
      );
    });
  }, [db.equipment, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? `Danh mục Thiết bị (${db.equipment.length})` : `Equipment Inventory (${db.equipment.length})`}
        </h1>
        <div className="flex flex-wrap gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm mã máy, tên...' : 'Search code, name...'}
            className="w-52"
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Lọc trạng thái thiết bị' : 'Filter equipment status'}
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            className="w-48"
            options={[
              { value: 'ALL', label: 'ALL' },
              { value: 'OPERATIONAL', label: 'OPERATIONAL' },
              { value: 'UNDER_MAINTENANCE', label: 'UNDER_MAINTENANCE' },
              { value: 'OUT_OF_SERVICE', label: 'OUT_OF_SERVICE' },
            ]}
          />
        </div>
      </div>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Tên thiết bị' : 'Equipment'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Khu vực' : 'Area'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Trạng thái kỹ thuật' : 'Technical Status'}</th>
                <th className="py-3 px-4 text-right">{locale === 'vi' ? 'Thao tác nhanh' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.map((eq) => {
                const area = db.areas.find((a) => a.id === eq.areaId);
                return (
                  <tr key={eq.id}>
                    <td className="py-3 px-4 font-mono-tabular font-bold">{eq.code}</td>
                    <td className="py-3 px-4 font-semibold">{locale === 'vi' ? eq.nameVi : eq.nameEn}</td>
                    <td className="py-3 px-4">{locale === 'vi' ? area?.nameVi : area?.nameEn}</td>
                    <td className="py-3 px-4"><StatusBadge status={eq.technicalStatus} locale={locale} /></td>
                    <td className="py-3 px-4 text-right">
                      {eq.technicalStatus === 'OPERATIONAL' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const res = serviceGateway.setEquipmentMaintenance(
                              account,
                              eq.id,
                              'UNDER_MAINTENANCE',
                              `Bảo trì định kỳ ${eq.code}`,
                              'Kiểm tra an toàn & hiệu chuẩn từ bảng thiết bị.',
                            );
                            pushToast({
                              kind: 'warning',
                              title: `${eq.code} → UNDER_MAINTENANCE`,
                              detail: `${res.impactCases.length} impact case(s) evaluated`,
                            });
                          }}
                        >
                          {locale === 'vi' ? 'Đưa vào bảo trì' : 'Mark Maintenance'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="solar"
                          onClick={() => {
                            serviceGateway.setEquipmentMaintenance(
                              account,
                              eq.id,
                              'OPERATIONAL',
                              `Hoàn tất bảo trì ${eq.code}`,
                              'Đã nghiệm thu an toàn vận hành.',
                            );
                            pushToast({ kind: 'success', title: `${eq.code} → OPERATIONAL` });
                          }}
                        >
                          {locale === 'vi' ? 'Khôi phục vận hành' : 'Restore Operational'}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={filtered.length}
            pageSize={pageSize}
          />
        </div>
      </Surface>
    </div>
  );
};

export const MaintenanceImpactPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);
  const [eqId, setEqId] = useState('eq_ref_01');
  const [title, setTitle] = useState('Kiểm tra ray trượt máy Reformer');

  const handleOpenMaint = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = serviceGateway.setEquipmentMaintenance(
        account,
        eqId,
        'UNDER_MAINTENANCE',
        title,
        'Mở phiếu từ màn hình Bảo trì & Đánh giá Tác động.',
      );
      pushToast({
        kind: 'warning',
        title: locale === 'vi' ? 'Đã mở phiếu bảo trì' : 'Maintenance Work Order opened',
        detail: `${res.impactCases.length} ${locale === 'vi' ? 'buổi bị tác động' : 'impact case(s)'}`,
      });
    } catch (err) {
      pushToast({ kind: 'error', title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err) });
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Bảo trì Thiết bị & Xử lý Tác động Lịch tập' : 'Maintenance & Impact Resolution'}
      </h1>

      <Surface className="p-5">
        <form onSubmit={handleOpenMaint} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <SelectField
            label={locale === 'vi' ? 'Chọn thiết bị' : 'Equipment'}
            value={eqId}
            onChange={setEqId}
            searchable
            options={db.equipment
              .filter((e) => e.technicalStatus === 'OPERATIONAL')
              .map((e) => ({
                value: e.id,
                label: `${e.code} — ${locale === 'vi' ? e.nameVi : e.nameEn}`,
                badge: e.areaId.replace('area_', '').toUpperCase(),
              }))}
          />
          <Input label={locale === 'vi' ? 'Mô tả sự cố' : 'Issue Title'} value={title} onChange={(e) => setTitle(e.target.value)} required />
          <Button type="submit" variant="carbon">
            {locale === 'vi' ? 'Mở phiếu bảo trì & Tính tác động' : 'Report Maintenance & Check Impact'}
          </Button>
        </form>
      </Surface>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Hồ sơ Tác động Lịch tập' : 'Maintenance Impact Cases'}
          </h2>
          {db.maintenanceImpactCases.length === 0 ? (
            <EmptyState title={locale === 'vi' ? 'Chưa có hồ sơ tác động nào' : 'No impact cases triggered'} />
          ) : (
            db.maintenanceImpactCases.map((c) => {
              const ses = db.sessions.find((s) => s.id === c.sessionId);
              return (
                <div key={c.id} className="p-4 rounded-[12px] border border-[#E2E4E8] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular font-bold">{c.equipmentId} → {c.sessionId}</span>
                    <StatusBadge status={c.resolutionStatus} locale={locale} />
                  </div>
                  <p className="font-semibold text-[#17181C]">
                    {ses ? (locale === 'vi' ? ses.titleVi : ses.titleEn) : c.sessionId}
                  </p>
                  <div className="rounded-[8px] bg-[#F7F8FA] border border-[#E9EAEE] p-2.5 font-mono-tabular text-[11px] text-[#494D56] space-y-0.5">
                    <p>
                      {locale === 'vi'
                        ? `Công suất trước: ${c.previousEffectiveCapacity} → Công suất sau: ${c.newEffectiveCapacity}`
                        : `Previous operational capacity: ${c.previousEffectiveCapacity} → New: ${c.newEffectiveCapacity}`}
                    </p>
                    <p>
                      {locale === 'vi'
                        ? `Đã điều chuyển tự động: ${c.autoReassignedCount} · Chờ quản lý xử lý: ${c.impactedBookingIds.length}`
                        : `Auto-reassigned: ${c.autoReassignedCount} · Unresolved bookings: ${c.impactedBookingIds.length}`}
                    </p>
                  </div>
                  {c.resolutionStatus === 'PENDING_MANAGER_DECISION' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          try {
                            serviceGateway.resolveMaintenanceImpactCase(
                              account,
                              c.id,
                              'CANCEL_EXCESS_BOOKINGS',
                              'Hủy vượt quá công suất máy & hoàn lượt đầy đủ',
                            );
                            pushToast({ kind: 'warning', title: locale === 'vi' ? 'Đã hủy chỗ dư & hoàn lượt' : 'Excess bookings cancelled & restored' });
                          } catch (err) {
                            pushToast({
                              kind: 'error',
                              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                            });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Hủy chỗ dư & Hoàn lượt' : 'Cancel Excess & Restore Credits'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          try {
                            serviceGateway.resolveMaintenanceImpactCase(account, c.id, 'MARK_RESOLVED', 'Đã xử lý');
                            pushToast({ kind: 'success', title: locale === 'vi' ? 'Đã đánh dấu xử lý xong' : 'Marked resolved' });
                          } catch (err) {
                            pushToast({
                              kind: 'error',
                              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
                            });
                          }
                        }}
                      >
                        {locale === 'vi' ? 'Đánh dấu đã xử lý' : 'Mark Resolved'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="font-bold text-sm text-[#17181C]">
            {locale === 'vi' ? 'Phiếu bảo trì (Work Orders)' : 'Work Orders'}
          </h2>
          <div className="divide-y divide-[#E9EAEE]">
            {db.maintenanceOrders.map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#17181C]">{locale === 'vi' ? m.titleVi : m.titleEn}</p>
                  <p className="text-[#686D76]">{m.equipmentId} · {m.description}</p>
                </div>
                <StatusBadge status={m.status} locale={locale} />
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};

export const AttendanceManagementPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.attendanceRecords
      .filter((att) => {
        if (statusFilter !== 'ALL' && att.status !== statusFilter) return false;
        if (!q) return true;
        const m = db.members.find((mem) => mem.id === att.memberId);
        const s = db.sessions.find((ses) => ses.id === att.sessionId);
        return (
          (m?.fullName.toLowerCase().includes(q) ?? false) ||
          (m?.memberCode.toLowerCase().includes(q) ?? false) ||
          (s?.titleVi.toLowerCase().includes(q) ?? false) ||
          (s?.titleEn.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => parseMs(b.markedAt) - parseMs(a.markedAt));
  }, [db.attendanceRecords, db.members, db.sessions, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi'
            ? `Theo dõi Điểm danh & Ra vào (${db.attendanceRecords.length})`
            : `Attendance & Facility Visits (${db.attendanceRecords.length})`}
        </h1>
        <div className="flex flex-wrap gap-2">
          <SearchField
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder={locale === 'vi' ? 'Tìm hội viên, lớp...' : 'Search member, class...'}
            className="w-56"
          />
          <SelectField
            ariaLabel={locale === 'vi' ? 'Lọc trạng thái điểm danh' : 'Filter attendance status'}
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            className="w-48"
            options={[
              { value: 'ALL', label: 'ALL' },
              { value: 'PRESENT', label: 'PRESENT' },
              { value: 'NO_SHOW', label: 'NO_SHOW' },
              { value: 'EXCUSED_ABSENCE', label: 'EXCUSED_ABSENCE' },
            ]}
          />
        </div>
      </div>

      <Surface className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">{locale === 'vi' ? 'Thời gian' : 'Marked At'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Hội viên' : 'Member'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Lớp học' : 'Session'}</th>
                <th className="py-3 px-4">{locale === 'vi' ? 'Kết quả' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {paged.map((att) => {
                const m = db.members.find((mem) => mem.id === att.memberId);
                const s = db.sessions.find((ses) => ses.id === att.sessionId);
                return (
                  <tr key={att.id}>
                    <td className="py-3 px-4 font-mono-tabular">{formatDisplayDateTime(att.markedAt, locale)}</td>
                    <td className="py-3 px-4 font-semibold">
                      <Link to={`/management/members/${att.memberId}`} className="hover:underline">
                        {m?.fullName ?? att.memberId}
                      </Link>
                    </td>
                    <td className="py-3 px-4">{s ? (locale === 'vi' ? s.titleVi : s.titleEn) : att.sessionId}</td>
                    <td className="py-3 px-4"><StatusBadge status={att.status} locale={locale} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-[#E9EAEE]">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      </Surface>
    </div>
  );
};
