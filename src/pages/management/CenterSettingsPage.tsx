import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, CalendarX, Clock, RotateCcw, Save, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { buildVnIso, formatDisplayDateTime, getVnDateKey } from '../../domains/shared/time';
import { CenterSettings } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { ConfirmDialog, PageHeader, SelectField } from '../../shared/ui/Controls';
import { Button, Input, Surface, useToastStore } from '../../shared/ui/Primitives';

export const CenterSettingsPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const toForm = (s: CenterSettings): Omit<CenterSettings, 'timezone'> => ({
    centerName: s.centerName,
    addressVi: s.addressVi,
    addressEn: s.addressEn,
    openHour: s.openHour,
    closeHour: s.closeHour,
    cancellationDeadlineHours: s.cancellationDeadlineHours,
    waitlistOfferDurationMinutes: s.waitlistOfferDurationMinutes,
    attendanceOpenBeforeMinutes: s.attendanceOpenBeforeMinutes,
    noShowFinalizeAfterMinutes: s.noShowFinalizeAfterMinutes,
    cleaningBufferDefaultMinutes: s.cleaningBufferDefaultMinutes,
    contactEmail: s.contactEmail ?? 'concierge@kinetiq.vn',
    contactPhone: s.contactPhone ?? '028 3822 8899',
  });

  const [syncedSettings, setSyncedSettings] = useState(db.settings);
  const [form, setForm] = useState<Omit<CenterSettings, 'timezone'>>(() => toForm(db.settings));

  if (syncedSettings !== db.settings) {
    setSyncedSettings(db.settings);
    setForm(toForm(db.settings));
  }

  const isDirty = useMemo(
    () =>
      form.centerName !== db.settings.centerName ||
      form.addressVi !== db.settings.addressVi ||
      form.addressEn !== db.settings.addressEn ||
      form.openHour !== db.settings.openHour ||
      form.closeHour !== db.settings.closeHour ||
      form.cancellationDeadlineHours !== db.settings.cancellationDeadlineHours ||
      form.waitlistOfferDurationMinutes !== db.settings.waitlistOfferDurationMinutes ||
      form.attendanceOpenBeforeMinutes !== db.settings.attendanceOpenBeforeMinutes ||
      form.noShowFinalizeAfterMinutes !== db.settings.noShowFinalizeAfterMinutes ||
      form.cleaningBufferDefaultMinutes !== db.settings.cleaningBufferDefaultMinutes ||
      (form.contactEmail ?? '') !== (db.settings.contactEmail ?? 'concierge@kinetiq.vn') ||
      (form.contactPhone ?? '') !== (db.settings.contactPhone ?? '028 3822 8899'),
    [db.settings, form],
  );

  const hoursImpact = useMemo(
    () =>
      serviceGateway.previewCenterSettingsImpact({
        openHour: form.openHour,
        closeHour: form.closeHour,
      }),
    [form.openHour, form.closeHour],
  );

  const saveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      serviceGateway.updateCenterSettings(account, form);
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã lưu cấu hình trung tâm' : 'Center settings updated',
        detail: `${form.openHour}–${form.closeHour} · ${form.cancellationDeadlineHours}h`,
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  const resetUnsaved = () => {
    setForm({
      centerName: db.settings.centerName,
      addressVi: db.settings.addressVi,
      addressEn: db.settings.addressEn,
      openHour: db.settings.openHour,
      closeHour: db.settings.closeHour,
      cancellationDeadlineHours: db.settings.cancellationDeadlineHours,
      waitlistOfferDurationMinutes: db.settings.waitlistOfferDurationMinutes,
      attendanceOpenBeforeMinutes: db.settings.attendanceOpenBeforeMinutes,
      noShowFinalizeAfterMinutes: db.settings.noShowFinalizeAfterMinutes,
      cleaningBufferDefaultMinutes: db.settings.cleaningBufferDefaultMinutes,
      contactEmail: db.settings.contactEmail ?? 'concierge@kinetiq.vn',
      contactPhone: db.settings.contactPhone ?? '028 3822 8899',
    });
  };

  // Facility closures state
  const defaultDay = getVnDateKey(db.demoClockIso);
  const [clsAreaId, setClsAreaId] = useState('ALL');
  const [clsTitleVi, setClsTitleVi] = useState('');
  const [clsTitleEn, setClsTitleEn] = useState('');
  const [clsStartDate, setClsStartDate] = useState(defaultDay);
  const [clsStartHm, setClsStartHm] = useState('08:00');
  const [clsEndDate, setClsEndDate] = useState(defaultDay);
  const [clsEndHm, setClsEndHm] = useState('12:00');
  const [clsReason, setClsReason] = useState('');
  const [clsPolicy, setClsPolicy] = useState<'CANCEL_AND_RESTORE' | 'BLOCK_IF_CONFLICT'>('CANCEL_AND_RESTORE');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const closureStartIso = buildVnIso(clsStartDate, clsStartHm);
  const closureEndIso = buildVnIso(clsEndDate, clsEndHm);
  const closureImpact = useMemo(() => {
    void db.closures;
    return serviceGateway.previewFacilityClosureImpact({
      areaId: clsAreaId === 'ALL' ? undefined : clsAreaId,
      startTime: closureStartIso,
      endTime: closureEndIso,
    });
  }, [clsAreaId, closureStartIso, closureEndIso, db.closures]);

  const handleCreateClosure = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = serviceGateway.createFacilityClosure(account, {
        areaId: clsAreaId === 'ALL' ? undefined : clsAreaId,
        titleVi: clsTitleVi,
        titleEn: clsTitleEn || clsTitleVi,
        startTime: closureStartIso,
        endTime: closureEndIso,
        reason: clsReason || clsTitleVi,
        handleAffectedSessions: clsPolicy,
      });
      setClsTitleVi('');
      setClsTitleEn('');
      setClsReason('');
      pushToast({
        kind: 'success',
        title: locale === 'vi' ? 'Đã tạo lịch đóng cửa khu vực' : 'Facility closure scheduled',
        detail:
          res.cancelledSessionIds.length > 0
            ? locale === 'vi'
              ? `Đã hủy ${res.cancelledSessionIds.length} lớp trùng lịch & hoàn 100% lượt cho hội viên.`
              : `Cancelled ${res.cancelledSessionIds.length} overlapping session(s) and restored credits.`
            : undefined,
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'QUẢN TRỊ VẬN HÀNH TRUNG TÂM' : 'OPERATIONAL CENTER GOVERNANCE'}
        title={locale === 'vi' ? 'Cài đặt Trung tâm & Chính sách' : 'Center Settings & Policies'}
        subtitle={
          locale === 'vi'
            ? 'Thiết lập thông tin chi nhánh, khung giờ mở cửa, chính sách đặt lịch – hủy chỗ và lịch đóng cửa bảo trì.'
            : 'Configure branch profile, opening hours, booking/attendance rules, and scheduled area closures.'
        }
        meta={
          isDirty ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFF7D6] border border-[#F5B700] text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Có thay đổi chưa lưu' : 'Unsaved changes'}
            </span>
          ) : undefined
        }
        actions={
          account?.role === 'SYSTEM_ADMIN' ? (
            <Link to="/admin">
              <Button size="sm" variant="outline">
                {locale === 'vi' ? 'Mở Bảng điều khiển Hệ thống (/admin)' : 'System & Demo Admin (/admin)'}
              </Button>
            </Link>
          ) : undefined
        }
      />

      <form onSubmit={saveSettings} className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Center Info & Opening Hours */}
          <Surface className="xl:col-span-6 p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E9EAEE] pb-3">
              <Building2 className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-display font-bold text-base text-[#17181C]">
                {locale === 'vi' ? 'Thông tin cơ sở & Giờ hoạt động' : 'Branch Profile & Operating Hours'}
              </h2>
            </div>

            <Input
              label={locale === 'vi' ? 'Tên trung tâm' : 'Center Name'}
              value={form.centerName}
              onChange={(e) => setForm((f) => ({ ...f, centerName: e.target.value }))}
              required
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label={locale === 'vi' ? 'Email tiếp nhận' : 'Contact Email'}
                type="email"
                value={form.contactEmail ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
              />
              <Input
                label={locale === 'vi' ? 'Hotline lễ tân' : 'Front Desk Phone'}
                value={form.contactPhone ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))}
              />
            </div>
            <Input
              label={locale === 'vi' ? 'Địa chỉ (Tiếng Việt)' : 'Address (Vietnamese)'}
              value={form.addressVi}
              onChange={(e) => setForm((f) => ({ ...f, addressVi: e.target.value }))}
              required
            />
            <Input
              label={locale === 'vi' ? 'Địa chỉ (Tiếng Anh)' : 'Address (English)'}
              value={form.addressEn}
              onChange={(e) => setForm((f) => ({ ...f, addressEn: e.target.value }))}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
              <Input
                label={locale === 'vi' ? 'Giờ mở cửa (HH:mm)' : 'Open Hour (HH:mm)'}
                value={form.openHour}
                onChange={(e) => setForm((f) => ({ ...f, openHour: e.target.value }))}
                placeholder="06:00"
                required
              />
              <Input
                label={locale === 'vi' ? 'Giờ đóng cửa (HH:mm)' : 'Close Hour (HH:mm)'}
                value={form.closeHour}
                onChange={(e) => setForm((f) => ({ ...f, closeHour: e.target.value }))}
                placeholder="22:00"
                required
              />
              <Input
                label={locale === 'vi' ? 'Múi giờ' : 'Timezone'}
                value="Asia/Ho_Chi_Minh"
                disabled
              />
            </div>

            {hoursImpact.impactedSessionsCount > 0 && (
              <div className="p-3.5 rounded-[10px] bg-[#FFF7D6] border border-[#F5B700]/60 flex items-start gap-2.5 text-xs text-[#17181C]">
                <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0 mt-0.5" />
                <span>
                  {locale === 'vi'
                    ? `Cảnh báo: Khung giờ ${form.openHour}–${form.closeHour} hiện nằm ngoài giờ của ${hoursImpact.impactedSessionsCount} buổi tập tương lai (${hoursImpact.impactedBookingCount} đặt chỗ đã xác nhận).`
                    : `Warning: ${hoursImpact.impactedSessionsCount} upcoming session(s) (${hoursImpact.impactedBookingCount} bookings) fall outside ${form.openHour}–${form.closeHour}.`}
                </span>
              </div>
            )}
          </Surface>

          {/* Operational Policy Rules */}
          <Surface className="xl:col-span-6 p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E9EAEE] pb-3">
              <Clock className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-display font-bold text-base text-[#17181C]">
                {locale === 'vi' ? 'Quy tắc Đặt lịch, Hàng chờ & Điểm danh' : 'Booking, Waitlist & Attendance Policies'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={locale === 'vi' ? 'Hạn chót hủy lịch miễn phí (giờ)' : 'Free Cancellation Cutoff (hours)'}
                type="number"
                min={0}
                max={72}
                value={form.cancellationDeadlineHours}
                onChange={(e) => setForm((f) => ({ ...f, cancellationDeadlineHours: Number(e.target.value) }))}
                hint={locale === 'vi' ? 'Áp dụng mặc định cho hủy & đổi lịch.' : 'Default free cancel & reschedule cutoff.'}
              />
              <Input
                label={locale === 'vi' ? 'Thời hạn giữ chỗ lời mời (phút)' : 'Waitlist Offer Hold (minutes)'}
                type="number"
                min={5}
                max={1440}
                value={form.waitlistOfferDurationMinutes}
                onChange={(e) => setForm((f) => ({ ...f, waitlistOfferDurationMinutes: Number(e.target.value) }))}
                hint={locale === 'vi' ? 'Hết hạn tự chuyển người kế tiếp.' : 'Auto-promotes next FIFO member on expiry.'}
              />
              <Input
                label={locale === 'vi' ? 'Mở điểm danh trước giờ lớp (phút)' : 'Attendance Open Before Start (min)'}
                type="number"
                min={0}
                max={180}
                value={form.attendanceOpenBeforeMinutes}
                onChange={(e) => setForm((f) => ({ ...f, attendanceOpenBeforeMinutes: Number(e.target.value) }))}
              />
              <Input
                label={locale === 'vi' ? 'Mốc chốt vắng mặt No-show (phút)' : 'No-Show Finalize After Start (min)'}
                type="number"
                min={0}
                max={240}
                value={form.noShowFinalizeAfterMinutes}
                onChange={(e) => setForm((f) => ({ ...f, noShowFinalizeAfterMinutes: Number(e.target.value) }))}
              />
              <Input
                label={locale === 'vi' ? 'Thời gian vệ sinh phòng mặc định (phút)' : 'Default Cleaning Buffer (min)'}
                type="number"
                min={0}
                max={60}
                value={form.cleaningBufferDefaultMinutes}
                onChange={(e) => setForm((f) => ({ ...f, cleaningBufferDefaultMinutes: Number(e.target.value) }))}
              />
            </div>

            <div className="pt-4 border-t border-[#E9EAEE] flex flex-wrap items-center justify-end gap-2.5">
              <Button type="button" variant="outline" onClick={resetUnsaved} disabled={!isDirty}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Hoàn tác thay đổi' : 'Discard Changes'}</span>
              </Button>
              <Button type="submit" variant="solar" disabled={!isDirty}>
                <Save className="w-3.5 h-3.5" />
                <span>{locale === 'vi' ? 'Lưu cấu hình trung tâm' : 'Save Center Settings'}</span>
              </Button>
            </div>
          </Surface>
        </div>
      </form>

      {/* Facility Closures Management */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E9EAEE] pb-3">
            <CalendarX className="w-4 h-4 text-[#17181C]" />
            <h2 className="font-display font-bold text-base text-[#17181C]">
              {locale === 'vi' ? 'Tạo lịch đóng cửa khu vực / toàn trung tâm' : 'Schedule Area or Facility Closure'}
            </h2>
          </div>

          <form onSubmit={handleCreateClosure} className="space-y-3.5">
            <SelectField
              label={locale === 'vi' ? 'Phạm vi áp dụng' : 'Target Scope'}
              value={clsAreaId}
              onChange={setClsAreaId}
              options={[
                {
                  value: 'ALL',
                  label: locale === 'vi' ? 'Toàn bộ trung tâm KINETIQ' : 'Entire KINETIQ Facility',
                },
                ...db.areas.map((a) => ({
                  value: a.id,
                  label: locale === 'vi' ? a.nameVi : a.nameEn,
                  badge: a.code,
                })),
              ]}
            />
            <Input
              label={locale === 'vi' ? 'Tiêu đề đóng cửa (VI)' : 'Closure Title (VI)'}
              value={clsTitleVi}
              onChange={(e) => setClsTitleVi(e.target.value)}
              placeholder={locale === 'vi' ? 'Ví dụ: Bảo trì sàn gỗ định kỳ' : 'e.g., Floor resurfacing'}
              required
            />
            <Input
              label={locale === 'vi' ? 'Tiêu đề (EN - tuỳ chọn)' : 'Closure Title (EN)'}
              value={clsTitleEn}
              onChange={(e) => setClsTitleEn(e.target.value)}
              placeholder="Optional English title"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="date"
                label={locale === 'vi' ? 'Từ ngày' : 'Start Date'}
                value={clsStartDate}
                onChange={(e) => setClsStartDate(e.target.value)}
                required
              />
              <Input
                label={locale === 'vi' ? 'Từ giờ (HH:mm)' : 'Start Time'}
                value={clsStartHm}
                onChange={(e) => setClsStartHm(e.target.value)}
                required
              />
              <Input
                type="date"
                label={locale === 'vi' ? 'Đến ngày' : 'End Date'}
                value={clsEndDate}
                onChange={(e) => setClsEndDate(e.target.value)}
                required
              />
              <Input
                label={locale === 'vi' ? 'Đến giờ (HH:mm)' : 'End Time'}
                value={clsEndHm}
                onChange={(e) => setClsEndHm(e.target.value)}
                required
              />
            </div>

            {closureImpact.affectedSessions.length > 0 && (
              <div className="p-3.5 rounded-[10px] bg-[#FDECE9] border border-[#B42318]/25 text-xs text-[#17181C] space-y-2">
                <p className="font-semibold text-[#B42318]">
                  {locale === 'vi'
                    ? `Ảnh hưởng ${closureImpact.affectedSessions.length} buổi tập · ${closureImpact.affectedBookingsCount} đặt chỗ đã xác nhận`
                    : `Impacts ${closureImpact.affectedSessions.length} session(s) · ${closureImpact.affectedBookingsCount} confirmed bookings`}
                </p>
                <SelectField
                  label={locale === 'vi' ? 'Phương án xử lý lớp trùng lịch' : 'Overlap Handling'}
                  value={clsPolicy}
                  onChange={(v) => setClsPolicy(v as 'CANCEL_AND_RESTORE' | 'BLOCK_IF_CONFLICT')}
                  options={[
                    {
                      value: 'CANCEL_AND_RESTORE',
                      label: locale === 'vi'
                        ? 'Hủy lớp trùng lịch, hoàn 100% lượt & báo hội viên'
                        : 'Cancel affected classes, restore 100% credits & notify',
                    },
                    {
                      value: 'BLOCK_IF_CONFLICT',
                      label: locale === 'vi'
                        ? 'Chặn lưu nếu còn lớp trùng lịch'
                        : 'Reject closure if sessions overlap',
                    },
                  ]}
                />
              </div>
            )}

            <Input
              label={locale === 'vi' ? 'Lý do chi tiết' : 'Reason'}
              value={clsReason}
              onChange={(e) => setClsReason(e.target.value)}
              placeholder={locale === 'vi' ? 'Ghi chú nội bộ...' : 'Operational note...'}
            />

            <Button type="submit" variant="carbon" className="w-full">
              {locale === 'vi' ? 'Áp dụng lịch đóng cửa' : 'Schedule Closure'}
            </Button>
          </form>
        </Surface>

        <Surface className="xl:col-span-7 p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[#17181C]">
            {locale === 'vi' ? `Lịch đóng cửa hiện hành (${db.closures.length})` : `Active & Scheduled Closures (${db.closures.length})`}
          </h2>
          {db.closures.length === 0 ? (
            <p className="text-sm text-[#686D76]">
              {locale === 'vi' ? 'Chưa có lịch đóng cửa nào được thiết lập.' : 'No facility closures scheduled.'}
            </p>
          ) : (
            <div className="divide-y divide-[#E9EAEE]">
              {db.closures.map((c) => {
                const area = c.areaId ? db.areas.find((a) => a.id === c.areaId) : null;
                return (
                  <div key={c.id} className="py-3.5 first:pt-1 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#F7F8FA] border border-[#E2E4E8] font-mono-tabular text-[11px] font-semibold text-[#17181C]">
                          {area ? (locale === 'vi' ? area.nameVi : area.nameEn) : locale === 'vi' ? 'Toàn trung tâm' : 'All Areas'}
                        </span>
                        <span className="font-mono-tabular text-xs text-[#686D76]">
                          {formatDisplayDateTime(c.startTime, locale)} → {formatDisplayDateTime(c.endTime, locale)}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#17181C]">
                        {locale === 'vi' ? c.titleVi : c.titleEn}
                      </p>
                      <p className="text-xs text-[#686D76]">{c.reason}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={locale === 'vi' ? 'Xóa lịch đóng cửa' : 'Remove closure'}
                      onClick={() => setDeleteTargetId(c.id)}
                    >
                      <Trash2 className="w-4 h-4 text-[#B42318]" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (!deleteTargetId) return;
          try {
            serviceGateway.deleteFacilityClosure(account, deleteTargetId);
            setDeleteTargetId(null);
            pushToast({
              kind: 'success',
              title: locale === 'vi' ? 'Đã gỡ bỏ lịch đóng cửa' : 'Closure removed',
            });
          } catch (err) {
            pushToast({
              kind: 'error',
              title: err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err),
            });
          }
        }}
        title={locale === 'vi' ? 'Gỡ lịch đóng cửa khu vực' : 'Remove Scheduled Closure'}
        description={
          locale === 'vi'
            ? 'Xóa lịch đóng cửa này sẽ mở lại quyền xếp lịch và check-in cho khung giờ tương ứng. Các buổi tập đã hủy trước đó sẽ không tự động mở lại.'
            : 'Removing this closure re-enables scheduling and zone entry for the window. Previously cancelled sessions remain cancelled.'
        }
        confirmLabel={locale === 'vi' ? 'Xóa lịch đóng cửa' : 'Remove Closure'}
      />
    </div>
  );
};
