import React, { useMemo, useState } from 'react';
import { Activity, CalendarOff, Plus } from 'lucide-react';
import { computeTrainerKpiAndPayroll } from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  buildVnIso,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  getVnDateKey,
} from '../../domains/shared/time';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

export const TrainerAssessmentsAndPayrollPage: React.FC = () => {
  const locale = useLocale();
  const account = useCurrentAccount();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const myTrainerId = account?.trainerId ?? 'trn_01';
  const [tab, setTab] = useState<'ASSESSMENTS' | 'PAYROLL' | 'LEAVE'>('ASSESSMENTS');
  const [payrollPeriod, setPayrollPeriod] = useState<'CURRENT_MONTH' | 'ALL'>('CURRENT_MONTH');
  const [createOpen, setCreateOpen] = useState(false);

  // Leave / Unavailability form
  const [leaveDate, setLeaveDate] = useState(() => getVnDateKey(db.demoClockIso));
  const [leaveStartHm, setLeaveStartHm] = useState('13:00');
  const [leaveEndHm, setLeaveEndHm] = useState('17:00');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveErr, setLeaveErr] = useState<string | null>(null);

  const [memberId, setMemberId] = useState('mem_001');
  const [weightKg, setWeightKg] = useState('56.5');
  const [heightCm, setHeightCm] = useState('166');
  const [bodyFat, setBodyFat] = useState('21.2');
  const [muscleMass, setMuscleMass] = useState('24.8');
  const [goalVi, setGoalVi] = useState('');
  const [injuryPrecautions, setInjuryPrecautions] = useState('');
  const [planNote, setPlanNote] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const memberMap = useMemo(() => new Map(db.members.map((m) => [m.id, m])), [db.members]);
  const dossierMap = useMemo(
    () => new Map((db.memberDossiers ?? []).map((d) => [d.memberId, d])),
    [db.memberDossiers],
  );

  const assessments = useMemo(
    () => (db.fitnessAssessments ?? []).filter((a) => a.trainerId === myTrainerId || account?.role === 'MANAGER' || account?.role === 'SYSTEM_ADMIN'),
    [db.fitnessAssessments, myTrainerId, account?.role],
  );

  const myPayroll = useMemo(() => {
    const monthPrefix = getVnDateKey(db.demoClockIso).slice(0, 7);
    return computeTrainerKpiAndPayroll(
      db,
      myTrainerId,
      payrollPeriod === 'CURRENT_MONTH'
        ? { dateFrom: `${monthPrefix}-01`, dateTo: `${monthPrefix}-31` }
        : { dateFrom: '2020-01-01', dateTo: '2099-12-31' },
    )[0];
  }, [db, myTrainerId, payrollPeriod]);

  const myUnavailabilities = useMemo(
    () => (db.trainerUnavailabilities ?? []).filter((u) => u.trainerId === myTrainerId),
    [db.trainerUnavailabilities, myTrainerId],
  );

  const handleSubmitLeave = (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveErr(null);
    try {
      serviceGateway.addTrainerUnavailability(account, {
        trainerId: myTrainerId,
        startTime: buildVnIso(leaveDate, leaveStartHm),
        endTime: buildVnIso(leaveDate, leaveEndHm),
        reason: leaveReason,
      });
      soundEngine.play('action.success');
      setLeaveReason('');
      pushToast({
        kind: 'success',
        title:
          locale === 'vi'
            ? 'Đã đăng ký khung giờ nghỉ phép / báo bận'
            : 'Leave / unavailability block saved',
      });
    } catch (err) {
      soundEngine.play('action.error');
      setLeaveErr(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      serviceGateway.recordFitnessAssessment(account, {
        memberId,
        weightKg: Number(weightKg),
        heightCm: Number(heightCm),
        bodyFatPercent: Number(bodyFat),
        muscleMassKg: Number(muscleMass),
        goalVi,
        injuryPrecautions: injuryPrecautions || undefined,
        trainingPlanNote: planNote,
      });
      soundEngine.play('action.success');
      setCreateOpen(false);
      setGoalVi('');
      setInjuryPrecautions('');
      setPlanNote('');
      pushToast({ kind: 'success', title: 'Đã lưu chỉ số InBody và giáo án học viên' });
    } catch (err) {
      soundEngine.play('action.error');
      setErrMsg(err instanceof KinetiqBusinessError ? err.getLocalized(locale) : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'CHUYÊN MÔN & BẢNG CÔNG HLV' : 'COACHING & PAYROLL'}
        title={locale === 'vi' ? 'Hồ sơ Thể chất (InBody) & Tổng hợp Giờ dạy' : 'InBody Assessments & Teaching Summary'}
        subtitle={
          locale === 'vi'
            ? 'Theo dõi chỉ số cơ thể, lưu ý y tế từ phiếu PAR-Q của lễ tân và đối chiếu giờ dạy thực tế cá nhân.'
            : 'Track member body composition, PAR-Q precautions, and personal teaching hours.'
        }
        actions={
          <Button size="sm" variant="solar" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span>Ghi nhận chỉ số InBody mới</span>
          </Button>
        }
      />

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'ASSESSMENTS' | 'PAYROLL' | 'LEAVE')}
        items={[
          {
            id: 'ASSESSMENTS',
            label: locale === 'vi' ? 'Hồ sơ InBody & Giáo án' : 'InBody & Plans',
            count: assessments.length,
          },
          {
            id: 'PAYROLL',
            label: locale === 'vi' ? 'Bảng công & Thu nhập' : 'Payroll Summary',
          },
          {
            id: 'LEAVE',
            label: locale === 'vi' ? 'Đăng ký nghỉ phép / Báo bận' : 'Leave & Unavailability',
            count: myUnavailabilities.length,
          },
        ]}
      />

      {tab === 'ASSESSMENTS' ? (
        assessments.length === 0 ? (
          <EmptyState title="Chưa có hồ sơ đo chỉ số InBody nào" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {assessments.map((a) => {
              const member = memberMap.get(a.memberId);
              const dos = dossierMap.get(a.memberId);
              return (
                <Surface key={a.id} className="p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#17181C]">{member?.fullName ?? a.memberId}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {member?.memberCode} · Đo ngày {formatDisplayDate(a.recordedAt, locale)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFF7D6] border border-[#F5B700]/45 font-mono-tabular font-bold text-[#17181C]">
                      <Activity className="w-3 h-3" />
                      {a.bmi ? `BMI ${a.bmi}` : 'InBody'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono-tabular">
                    <div className="p-2.5 rounded-[8px] bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Cân nặng</div>
                      <div className="font-bold text-sm">{a.weightKg} kg</div>
                    </div>
                    <div className="p-2.5 rounded-[8px] bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Tỷ lệ mỡ</div>
                      <div className="font-bold text-sm">{a.bodyFatPercent}%</div>
                    </div>
                    <div className="p-2.5 rounded-[8px] bg-[#F7F8FA]">
                      <div className="text-[10px] text-[#686D76]">Khối cơ</div>
                      <div className="font-bold text-sm">{a.muscleMassKg} kg</div>
                    </div>
                  </div>
                  <p><strong className="text-[#17181C]">Mục tiêu:</strong> {a.goalVi}</p>
                  <p><strong className="text-[#17181C]">Giáo án:</strong> {a.trainingPlanNote}</p>
                  {(a.injuryPrecautions || dos?.medicalNotes) && (
                    <div className="p-2.5 rounded-[8px] bg-[#FDECE9]/70 border border-[#B42318]/20 text-[#B42318]">
                      <strong>Lưu ý an toàn / PAR-Q:</strong> {a.injuryPrecautions ?? dos?.medicalNotes}
                    </div>
                  )}
                </Surface>
              );
            })}
          </div>
        )
      ) : tab === 'PAYROLL' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#565B64]">
              {locale === 'vi'
                ? 'Thống kê số buổi giảng dạy & thu nhập dự kiến theo kỳ kế toán.'
                : 'Teaching sessions and estimated compensation by payroll period.'}
            </p>
            <SelectField
              ariaLabel={locale === 'vi' ? 'Kỳ bảng công' : 'Payroll period'}
              value={payrollPeriod}
              onChange={(v) => setPayrollPeriod(v as 'CURRENT_MONTH' | 'ALL')}
              className="w-56"
              options={[
                {
                  value: 'CURRENT_MONTH',
                  label:
                    locale === 'vi'
                      ? `Tháng hiện tại (${getVnDateKey(db.demoClockIso).slice(0, 7)})`
                      : `Current Month (${getVnDateKey(db.demoClockIso).slice(0, 7)})`,
                },
                {
                  value: 'ALL',
                  label: locale === 'vi' ? 'Lũy kế toàn bộ lịch sử' : 'All-Time Cumulative',
                },
              ]}
            />
          </div>
          {myPayroll ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Surface className="p-5">
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng lớp nhóm phụ trách' : 'Group Classes'}</p>
                <p className="font-mono-tabular text-2xl font-extrabold mt-1">{myPayroll.groupSessionsCount}</p>
              </Surface>
              <Surface className="p-5">
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng buổi PT 1-1' : '1-on-1 PT Sessions'}</p>
                <p className="font-mono-tabular text-2xl font-extrabold mt-1">{myPayroll.ptSessionsCount}</p>
              </Surface>
              <Surface className="p-5">
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng giờ giảng dạy' : 'Total Teaching Hours'}</p>
                <p className="font-mono-tabular text-2xl font-extrabold mt-1">
                  {myPayroll.totalHours} {locale === 'vi' ? 'giờ' : 'hrs'}
                </p>
              </Surface>
              <Surface className="p-5">
                <p className="text-xs text-[#686D76]">{locale === 'vi' ? 'Tổng thu nhập dự kiến' : 'Estimated Compensation'}</p>
                <p className="font-mono-tabular text-2xl font-extrabold text-[#15803D] mt-1">
                  {formatVnd(myPayroll.estimatedTotalVnd, locale)}
                </p>
                <p className="text-[11px] text-[#686D76] mt-1">
                  {locale === 'vi' ? 'Cơ bản:' : 'Base:'} {formatVnd(myPayroll.estimatedBaseVnd, locale)} ·{' '}
                  {locale === 'vi' ? 'Hoa hồng:' : 'Comm:'} {formatVnd(myPayroll.estimatedCommissionVnd, locale)}
                </p>
              </Surface>
            </div>
          ) : (
            <EmptyState title={locale === 'vi' ? 'Chưa có dữ liệu bảng công cho tài khoản này' : 'No payroll data for this account'} />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Surface className="lg:col-span-5 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <CalendarOff className="w-4 h-4 text-[#17181C]" />
              <h2 className="font-bold text-sm text-[#17181C]">
                {locale === 'vi' ? 'Đăng ký khung giờ nghỉ phép / bận' : 'Submit Leave / Unavailability Block'}
              </h2>
            </div>
            {leaveErr && <ErrorState message={leaveErr} />}
            <form onSubmit={handleSubmitLeave} className="space-y-3.5 text-xs">
              <Input
                label={locale === 'vi' ? 'Ngày nghỉ / báo bận' : 'Date'}
                type="date"
                value={leaveDate}
                onChange={(e) => setLeaveDate(e.target.value)}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={locale === 'vi' ? 'Từ giờ (HH:mm)' : 'From (HH:mm)'}
                  value={leaveStartHm}
                  onChange={(e) => setLeaveStartHm(e.target.value)}
                  required
                />
                <Input
                  label={locale === 'vi' ? 'Đến giờ (HH:mm)' : 'Until (HH:mm)'}
                  value={leaveEndHm}
                  onChange={(e) => setLeaveEndHm(e.target.value)}
                  required
                />
              </div>
              <Input
                label={locale === 'vi' ? 'Lý do (bắt buộc)' : 'Reason (required)'}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder={locale === 'vi' ? 'VD: Đào tạo chứng chỉ chuyên môn / việc cá nhân...' : 'e.g. Certification workshop / personal leave'}
                required
              />
              <Button type="submit" variant="solar" className="w-full">
                {locale === 'vi' ? 'Lưu khung giờ báo bận' : 'Save Unavailability Block'}
              </Button>
            </form>
          </Surface>

          <Surface className="lg:col-span-7 p-5 space-y-3">
            <h2 className="font-bold text-sm text-[#17181C]">
              {locale === 'vi' ? 'Danh sách khung giờ đã đăng ký nghỉ phép' : 'Logged Unavailability Blocks'} ({myUnavailabilities.length})
            </h2>
            {myUnavailabilities.length === 0 ? (
              <EmptyState
                title={locale === 'vi' ? 'Chưa có lịch báo bận nào' : 'No leave blocks recorded'}
                description={
                  locale === 'vi'
                    ? 'Hệ thống sẽ tự động chặn xếp lớp mới và đặt lịch PT 1-1 trong các khung giờ bạn đã đăng ký báo bận.'
                    : 'The scheduler automatically prevents class assignments and PT bookings during logged blocks.'
                }
              />
            ) : (
              <div className="divide-y divide-[#E9EAEE] text-xs">
                {myUnavailabilities.map((u) => (
                  <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono-tabular font-bold text-[#17181C]">
                        {formatDisplayDateTime(u.startTime, locale)} → {formatDisplayDateTime(u.endTime, locale)}
                      </p>
                      <p className="text-[#565B64] mt-0.5">{u.reason}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF7D6] text-[#92400E] font-semibold text-[11px]">
                      {locale === 'vi' ? 'Chặn xếp lịch' : 'Blocked'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Surface>
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ghi nhận chỉ số thể chất (InBody) mới"
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          {errMsg && <ErrorState message={errMsg} />}
          <SelectField
            label={locale === 'vi' ? 'Chọn học viên (600+ hồ sơ)' : 'Select Member (600+ records)'}
            value={memberId}
            onChange={setMemberId}
            searchable
            options={db.members.map((m) => ({
              value: m.id,
              label: `${m.memberCode} — ${m.fullName}`,
              description: m.phone,
            }))}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input label="Cân nặng (kg)" type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} required />
            <Input label="Chiều cao (cm)" type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
            <Input label="Mỡ cơ thể (%)" type="number" step="0.1" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} required />
            <Input label="Khối cơ (kg)" type="number" step="0.1" value={muscleMass} onChange={(e) => setMuscleMass(e.target.value)} required />
          </div>
          <Input label="Mục tiêu tập luyện" value={goalVi} onChange={(e) => setGoalVi(e.target.value)} required placeholder="VD: Giảm mỡ bụng dưới, tăng sức bền..." />
          <Input label="Lưu ý chấn thương (nếu có)" value={injuryPrecautions} onChange={(e) => setInjuryPrecautions(e.target.value)} />
          <Input label="Ghi chú giáo án đề xuất" value={planNote} onChange={(e) => setPlanNote(e.target.value)} required placeholder="VD: 3 buổi/tuần kết hợp Core và giãn cơ..." />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button type="submit" variant="solar">Lưu hồ sơ</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
