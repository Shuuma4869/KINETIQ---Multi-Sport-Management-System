import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  computeRetentionWatchlist,
  computeTrainerKpiAndPayroll,
} from '../../domains/reporting/enterpriseAnalytics';
import { formatDisplayDate, formatVnd } from '../../domains/shared/time';
import { useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { soundEngine } from '../../shared/audio/soundEngine';
import { downloadCsvUtf8 } from '../../shared/utils/printDocuments';
import { PageHeader, SelectField } from '../../shared/ui/Controls';
import {
  Button,
  EmptyState,
  Surface,
  Tabs,
  useToastStore,
} from '../../shared/ui/Primitives';

export const ManagerHrAndRetentionPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'PAYROLL' | 'RETENTION'>('PAYROLL');
  const [horizonDays, setHorizonDays] = useState('14');

  const trainerRows = useMemo(() => computeTrainerKpiAndPayroll(db), [db]);
  const retentionRows = useMemo(
    () => computeRetentionWatchlist(db, Number(horizonDays)),
    [db, horizonDays],
  );

  const totalPayrollVnd = trainerRows.reduce((s, r) => s + r.estimatedTotalVnd, 0);

  const exportPayroll = () => {
    downloadCsvUtf8(
      'bang-cong-va-thu-lao-HLV.csv',
      ['Huấn luyện viên', 'Chức danh', 'Số lớp nhóm', 'Số buổi PT 1-1', 'Tổng giờ dạy', 'Tỷ lệ lấp đầy (%)', 'Lương cơ bản', 'Phụ cấp & Hoa hồng', 'Tổng dự tính'],
      trainerRows.map((r) => [
        r.fullName,
        r.specialtyVi,
        r.groupSessionsCount,
        r.ptSessionsCount,
        r.totalHours,
        r.avgFillRatePercent,
        r.estimatedBaseVnd,
        r.estimatedCommissionVnd,
        r.estimatedTotalVnd,
      ]),
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất bảng công & dự tính thù lao HLV (CSV)' });
  };

  const exportRetention = () => {
    downloadCsvUtf8(
      `danh-sach-hoi-vien-sap-het-han-${horizonDays}-ngay.csv`,
      ['Mã hội viên', 'Họ tên', 'Số điện thoại', 'Gói hiện tại', 'Ngày hết hạn', 'Số ngày còn lại', 'Mức ưu tiên'],
      retentionRows.map((r) => [
        r.memberCode,
        r.fullName,
        r.phone,
        r.planNameVi,
        r.endsAt.slice(0, 10),
        r.daysLeft,
        r.riskLevel === 'HIGH' ? 'Cao' : r.riskLevel === 'MEDIUM' ? 'Trung bình' : 'Thấp',
      ]),
    );
    soundEngine.play('action.success');
    pushToast({ kind: 'success', title: 'Đã xuất danh sách hội viên cần chăm sóc gia hạn' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        overline={locale === 'vi' ? 'ĐIỀU HÀNH NHÂN SỰ & TĂNG TRƯỞNG' : 'HR & MEMBER RETENTION'}
        title={
          locale === 'vi'
            ? 'Bảng công HLV, Dự tính Thù lao & Giữ chân Hội viên'
            : 'Trainer Teaching Log, Payroll & Retention Watchlist'
        }
        subtitle={
          locale === 'vi'
            ? 'Tổng hợp giờ giảng dạy, hiệu suất lấp đầy lớp học và danh sách hội viên sắp hết hạn cần đội ngũ Lễ tân/Quản lý chăm sóc gia hạn.'
            : 'Monitor coach teaching hours, estimated compensation, and expiring memberships.'
        }
        actions={
          <Button size="sm" variant="solar" onClick={tab === 'PAYROLL' ? exportPayroll : exportRetention}>
            <Download className="w-3.5 h-3.5" />
            <span>{tab === 'PAYROLL' ? 'Xuất bảng công HLV (CSV)' : 'Xuất danh sách gia hạn (CSV)'}</span>
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tổng quỹ lương & hoa hồng dự tính</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {formatVnd(totalPayrollVnd, locale)}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Tổng giờ giảng dạy toàn đội ngũ</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#17181C] mt-1">
            {trainerRows.reduce((s, r) => s + r.totalHours, 0).toFixed(1)} giờ
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-xs text-[#686D76]">Hội viên sắp hết hạn trong {horizonDays} ngày</p>
          <p className="font-mono-tabular text-xl font-extrabold text-[#B42318] mt-1">
            {retentionRows.length}
          </p>
        </Surface>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          activeId={tab}
          onChange={(id) => setTab(id as 'PAYROLL' | 'RETENTION')}
          items={[
            { id: 'PAYROLL', label: 'Bảng công & Thù lao HLV', count: trainerRows.length },
            { id: 'RETENTION', label: 'Cảnh báo Sắp hết hạn & Giữ chân', count: retentionRows.length },
          ]}
        />
        {tab === 'RETENTION' && (
          <SelectField
            ariaLabel="Chọn khoảng thời gian cảnh báo"
            value={horizonDays}
            onChange={setHorizonDays}
            className="w-52"
            options={[
              { value: '7', label: 'Trong 7 ngày tới' },
              { value: '14', label: 'Trong 14 ngày tới' },
              { value: '30', label: 'Trong 30 ngày tới' },
            ]}
          />
        )}
      </div>

      {tab === 'PAYROLL' ? (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
              <tr>
                <th className="py-3 px-4">Huấn luyện viên</th>
                <th className="py-3 px-4 text-center">Lớp nhóm</th>
                <th className="py-3 px-4 text-center">Buổi PT 1-1</th>
                <th className="py-3 px-4 text-center">Tổng giờ dạy</th>
                <th className="py-3 px-4 text-center">Lấp đầy TB</th>
                <th className="py-3 px-4 text-right">Lương cơ bản</th>
                <th className="py-3 px-4 text-right">Hoa hồng & Thưởng</th>
                <th className="py-3 px-4 text-right">Tổng dự tính</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAEE]">
              {trainerRows.map((r) => (
                <tr key={r.trainerId} className="hover:bg-[#F7F8FA]">
                  <td className="py-3 px-4">
                    <p className="font-bold text-[#17181C]">{r.fullName}</p>
                    <p className="text-[11px] text-[#686D76]">{r.specialtyVi}</p>
                  </td>
                  <td className="py-3 px-4 text-center font-mono-tabular">{r.groupSessionsCount}</td>
                  <td className="py-3 px-4 text-center font-mono-tabular">{r.ptSessionsCount}</td>
                  <td className="py-3 px-4 text-center font-mono-tabular font-semibold">{r.totalHours}h</td>
                  <td className="py-3 px-4 text-center font-mono-tabular">{r.avgFillRatePercent}%</td>
                  <td className="py-3 px-4 text-right font-mono-tabular">{formatVnd(r.estimatedBaseVnd, locale)}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-[#15803D]">
                    {formatVnd(r.estimatedCommissionVnd, locale)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-extrabold text-[#17181C]">
                    {formatVnd(r.estimatedTotalVnd, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      ) : (
        <Surface className="overflow-x-auto">
          {retentionRows.length === 0 ? (
            <div className="p-6">
              <EmptyState title={`Không có gói hội viên nào hết hạn trong ${horizonDays} ngày tới`} />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] border-b border-[#E2E4E8] text-[#686D76]">
                <tr>
                  <th className="py-3 px-4">Hội viên</th>
                  <th className="py-3 px-4">Gói hiện tại</th>
                  <th className="py-3 px-4">Ngày hết hạn</th>
                  <th className="py-3 px-4 text-center">Còn lại</th>
                  <th className="py-3 px-4">Mức ưu tiên</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAEE]">
                {retentionRows.map((r) => (
                  <tr key={`${r.memberId}-${r.endsAt}`} className="hover:bg-[#F7F8FA]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#17181C]">{r.fullName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#686D76]">
                        {r.memberCode} · {r.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4">{r.planNameVi}</td>
                    <td className="py-3 px-4 font-mono-tabular">{formatDisplayDate(r.endsAt, locale)}</td>
                    <td className="py-3 px-4 text-center font-mono-tabular font-bold">{r.daysLeft} ngày</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          r.riskLevel === 'HIGH'
                            ? 'bg-[#FDECE9] text-[#B42318]'
                            : r.riskLevel === 'MEDIUM'
                              ? 'bg-[#FFF7D6] text-[#92400E]'
                              : 'bg-[#F0F1F3] text-[#494D56]'
                        }`}
                      >
                        {r.riskLevel === 'HIGH' ? 'Khẩn cấp' : r.riskLevel === 'MEDIUM' ? 'Cần gọi sớm' : 'Theo dõi'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/management/members/${r.memberId}`}
                        className="inline-flex items-center px-3 py-1 rounded-[8px] border border-[#D8DBE2] bg-white hover:bg-[#F7F8FA] font-semibold text-[#17181C]"
                      >
                        Xem
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Surface>
      )}
    </div>
  );
};
