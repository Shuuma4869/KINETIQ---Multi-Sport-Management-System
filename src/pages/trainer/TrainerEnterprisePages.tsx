import React, { useMemo, useState } from 'react';
import { Activity, Plus } from 'lucide-react';
import { computeTrainerKpiAndPayroll } from '../../domains/reporting/enterpriseAnalytics';
import { KinetiqBusinessError } from '../../domains/shared/errors';
import { formatDisplayDate, formatVnd } from '../../domains/shared/time';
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
  const [tab, setTab] = useState<'ASSESSMENTS' | 'PAYROLL'>('ASSESSMENTS');
  const [createOpen, setCreateOpen] = useState(false);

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

  const myPayroll = useMemo(
    () => computeTrainerKpiAndPayroll(db, myTrainerId)[0],
    [db, myTrainerId],
  );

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
        onChange={(id) => setTab(id as 'ASSESSMENTS' | 'PAYROLL')}
        items={[
          { id: 'ASSESSMENTS', label: 'Hồ sơ InBody & Giáo án', count: assessments.length },
          { id: 'PAYROLL', label: 'Bảng công & Thu nhập dự kiến' },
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
      ) : myPayroll ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Surface className="p-5">
            <p className="text-xs text-[#686D76]">Tổng lớp nhóm phụ trách</p>
            <p className="font-mono-tabular text-2xl font-extrabold mt-1">{myPayroll.groupSessionsCount}</p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-[#686D76]">Tổng buổi PT 1-1</p>
            <p className="font-mono-tabular text-2xl font-extrabold mt-1">{myPayroll.ptSessionsCount}</p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-[#686D76]">Tổng giờ giảng dạy</p>
            <p className="font-mono-tabular text-2xl font-extrabold mt-1">{myPayroll.totalHours} giờ</p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-[#686D76]">Tổng thu nhập dự kiến</p>
            <p className="font-mono-tabular text-2xl font-extrabold text-[#15803D] mt-1">
              {formatVnd(myPayroll.estimatedTotalVnd, locale)}
            </p>
            <p className="text-[11px] text-[#686D76] mt-1">
              Cơ bản: {formatVnd(myPayroll.estimatedBaseVnd, locale)} · Hoa hồng: {formatVnd(myPayroll.estimatedCommissionVnd, locale)}
            </p>
          </Surface>
        </div>
      ) : (
        <EmptyState title="Chưa có dữ liệu bảng công cho tài khoản này" />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ghi nhận chỉ số thể chất (InBody) mới"
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
          {errMsg && <ErrorState message={errMsg} />}
          <SelectField
            label="Chọn học viên"
            value={memberId}
            onChange={setMemberId}
            searchable
            options={db.members.slice(0, 60).map((m) => ({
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
