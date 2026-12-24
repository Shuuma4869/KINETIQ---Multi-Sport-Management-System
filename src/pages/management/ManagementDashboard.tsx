import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  computeDailyBookingsSeries,
  computeOperationalKpis,
  computePlanRevenueBreakdown,
} from '../../domains/reporting/analytics';
import { formatDisplayDateTime, formatVnd } from '../../domains/shared/time';
import { useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { LiveClockBadge } from '../../shared/ui/LiveClockBadge';
import { Button, Input, StatusBadge, Surface } from '../../shared/ui/Primitives';

export const ManagementDashboardPage: React.FC = () => {
  const locale = useLocale();
  const navigate = useNavigate();
  const { db } = useKinetiqStore();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const filter = dateFrom || dateTo ? { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined } : undefined;

  const kpis = computeOperationalKpis(db, filter);
  const dailySeries = computeDailyBookingsSeries(db, 6);
  const revByPlan = computePlanRevenueBreakdown(db, filter);

  const openMaintenance = db.maintenanceOrders.filter((m) => m.status !== 'RESOLVED');
  const pendingImpact = db.maintenanceImpactCases.filter(
    (c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION',
  );
  const openLeads = db.leads.filter((l) => l.status === 'NEW' || l.status === 'CONTACTED');

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#686D76]">
            {locale === 'vi' ? 'TRUNG TÂM ĐIỀU HÀNH' : 'OPERATIONAL COMMAND CENTER'}
          </p>
          <h1 className="font-display font-extrabold kinetiq-page-title text-[#17181C]">
            {locale === 'vi' ? 'Tổng quan vận hành KINETIQ' : 'KINETIQ Center Overview'}
          </h1>
          <LiveClockBadge locale={locale} compact />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-38">
            <Input
              type="date"
              label={locale === 'vi' ? 'Từ ngày' : 'From'}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="w-38">
            <Input
              type="date"
              label={locale === 'vi' ? 'Đến ngày' : 'To'}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          {(dateFrom || dateTo) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
            >
              {locale === 'vi' ? 'Xóa lọc' : 'Clear'}
            </Button>
          )}
          <Button variant="outline" onClick={() => navigate('/management/tasks')}>
            {locale === 'vi' ? 'Trung tâm tác vụ' : 'Action Queue'}
          </Button>
          <Button variant="solar" onClick={() => navigate('/management/schedule')}>
            <span>{locale === 'vi' ? 'Lập lịch lớp mới' : 'Schedule Session'}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {dateFrom && dateTo && dateFrom > dateTo && (
        <div className="p-3 rounded-[10px] bg-[#FDECE9] border border-[#B42318]/25 text-xs font-medium text-[#B42318]">
          {locale === 'vi'
            ? 'Ngày bắt đầu đang lớn hơn ngày kết thúc — vui lòng chọn lại khoảng thời gian hợp lệ.'
            : 'Start date is after end date — please select a valid date range.'}
        </div>
      )}

      {/* Derived KPI Strip with Direct Drill-Downs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <Link to="/management/members" className="block">
          <Surface className="p-5 sm:p-6 hover:border-[#17181C] transition-colors h-full">
            <p className="text-sm font-medium text-[#686D76]">
              {locale === 'vi' ? 'Hồ sơ hoạt động & Gói hiệu lực' : 'Active Profiles & Memberships'}
            </p>
            <p className="font-mono-tabular kinetiq-kpi-value font-extrabold text-[#17181C] mt-1.5">
              {kpis.activeMembersCount}
            </p>
            <p className="text-xs font-mono-tabular text-[#686D76] mt-2">
              {kpis.membersWithValidMembershipCount} {locale === 'vi' ? 'giữ gói còn hạn' : 'valid plans'} ·{' '}
              {kpis.currentFacilityOccupancy} {locale === 'vi' ? 'đang trong trung tâm' : 'in facility'}
            </p>
          </Surface>
        </Link>

        <Link to="/management/bookings" className="block">
          <Surface className="p-5 sm:p-6 hover:border-[#17181C] transition-colors h-full">
            <p className="text-sm font-medium text-[#686D76]">
              {locale === 'vi' ? 'Tỷ lệ lấp đầy & Điểm danh' : 'Fill & Attendance Rate'}
            </p>
            <p className="font-mono-tabular kinetiq-kpi-value font-extrabold text-[#17181C] mt-1.5">
              {kpis.classFillRatePercent}%
            </p>
            <p className="text-xs font-mono-tabular text-[#686D76] mt-2">
              {locale === 'vi' ? 'Có mặt:' : 'Present:'} {kpis.attendanceRatePercent}% · {locale === 'vi' ? 'Vắng:' : 'No-show:'}{' '}
              {kpis.noShowRatePercent}%
            </p>
          </Surface>
        </Link>

        <Link to="/management/finance" className="block">
          <Surface className="p-5 sm:p-6 hover:border-[#17181C] transition-colors h-full">
            <p className="text-sm font-medium text-[#686D76]">
              {locale === 'vi' ? 'Doanh thu thực thu ròng' : 'Net Collected Revenue'}
            </p>
            <p className="font-mono-tabular kinetiq-kpi-value font-extrabold text-[#17181C] mt-1.5">
              {formatVnd(kpis.netCollectedVnd, locale)}
            </p>
            <p className="text-xs font-mono-tabular text-[#686D76] mt-2">
              {locale === 'vi' ? 'Thu:' : 'Gross:'} {formatVnd(kpis.grossCollectedVnd, locale)} ·{' '}
              {locale === 'vi' ? 'Hoàn:' : 'Refunds:'} {formatVnd(kpis.totalRefundedVnd, locale)}
            </p>
          </Surface>
        </Link>

        <Link to="/management/maintenance" className="block">
          <Surface className="p-5 sm:p-6 hover:border-[#17181C] transition-colors h-full">
            <p className="text-sm font-medium text-[#686D76]">
              {locale === 'vi' ? 'Sẵn sàng thiết bị' : 'Equipment Readiness'}
            </p>
            <p className="font-mono-tabular kinetiq-kpi-value font-extrabold text-[#17181C] mt-1.5">
              {kpis.operationalEquipmentCount}/{kpis.totalEquipmentCount}
            </p>
            <p className="text-xs font-mono-tabular text-[#B42318] mt-2">
              {kpis.openMaintenanceCount} {locale === 'vi' ? 'phiếu bảo trì mở' : 'open work orders'}
            </p>
          </Surface>
        </Link>
      </div>

      {/* Operational Alerts + Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Surface className="xl:col-span-7 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-[#17181C]">
              {locale === 'vi' ? 'Biểu đồ Đặt chỗ & Điểm danh theo ngày' : 'Daily Bookings & Attendance'}
            </h2>
            <span className="font-mono-tabular text-xs sm:text-sm text-[#686D76]">
              {db.bookings.length} {locale === 'vi' ? 'lượt đặt chỗ' : 'bookings'}
            </span>
          </div>
          <div className="h-[320px] sm:h-[360px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E9EAEE" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#686D76' }} />
                <YAxis tick={{ fontSize: 11, fill: '#686D76' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="attended"
                  name={locale === 'vi' ? 'Có mặt' : 'Attended'}
                  fill="#17181C"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="confirmed"
                  name={locale === 'vi' ? 'Đã đặt' : 'Confirmed'}
                  fill="#FFD43B"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="noShow"
                  name={locale === 'vi' ? 'Vắng mặt' : 'No-show'}
                  fill="#B42318"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="xl:col-span-5 p-6 space-y-4">
          <h2 className="font-display font-bold text-lg text-[#17181C]">
            {locale === 'vi' ? 'Cảnh báo & Cần xử lý ngay' : 'Actionable Operational Alerts'}
          </h2>
          <div className="space-y-2.5">
            {openMaintenance.slice(0, 3).map((m) => (
              <Link
                key={m.id}
                to="/management/maintenance"
                className="p-3 rounded-[10px] border border-[#B42318]/25 bg-[#FDECE9]/60 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-[#B42318] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#17181C] truncate">
                    {locale === 'vi' ? m.titleVi : m.titleEn}
                  </p>
                  <p className="text-[11px] text-[#686D76] truncate">{m.description}</p>
                </div>
              </Link>
            ))}

            {pendingImpact.length > 0 && (
              <Link
                to="/management/maintenance"
                className="p-3 rounded-[10px] border border-[#F5B700] bg-[#FFF7D6] flex items-center justify-between gap-2 text-xs font-semibold text-[#17181C]"
              >
                <span>
                  {pendingImpact.length}{' '}
                  {locale === 'vi'
                    ? 'Hồ sơ tác động bảo trì cần quyết định'
                    : 'Maintenance impact case(s) awaiting decision'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
            )}

            <Link
              to="/management/leads"
              className="p-3 rounded-[10px] border border-[#E2E4E8] bg-[#F7F8FA] flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-medium text-[#17181C]">
                {openLeads.length} {locale === 'vi' ? 'Khách tập thử đang chờ xử lý' : 'Trial leads awaiting follow-up'}
              </span>
              <span className="font-semibold text-[#17181C]">{locale === 'vi' ? 'Xem →' : 'View →'}</span>
            </Link>

            <Link
              to="/management/members"
              className="p-3 rounded-[10px] border border-[#E2E4E8] bg-[#F7F8FA] flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-medium text-[#17181C]">
                {kpis.upcomingExpirations7Days}{' '}
                {locale === 'vi' ? 'Gói hội viên sắp hết hạn trong 7 ngày' : 'Memberships expiring within 7 days'}
              </span>
              <span className="font-semibold text-[#17181C]">{locale === 'vi' ? 'Xem →' : 'View →'}</span>
            </Link>
          </div>

          <div className="pt-3 border-t border-[#E9EAEE] space-y-2">
            <p className="text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Doanh thu thực thu theo gói' : 'Net Collected by Plan'}
            </p>
            {revByPlan.map((item) => (
              <div key={item.planId} className="flex items-center justify-between text-xs">
                <span className="text-[#686D76] truncate">
                  {locale === 'vi' ? item.nameVi : item.nameEn}
                </span>
                <span className="font-mono-tabular font-semibold text-[#17181C]">
                  {formatVnd(item.netCollectedVnd, locale)}
                </span>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};

export const TasksCenterPage: React.FC = () => {
  const locale = useLocale();
  const { db } = useKinetiqStore();

  const pendingOffers = db.waitlistOffers.filter((o) => o.status === 'PENDING');
  const openMaint = db.maintenanceOrders.filter((m) => m.status !== 'RESOLVED');
  const pendingImpacts = db.maintenanceImpactCases.filter(
    (c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION',
  );
  const newLeads = db.leads.filter((l) => l.status === 'NEW');

  return (
    <div className="space-y-6">
      <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
        {locale === 'vi' ? 'Trung tâm tác vụ vận hành' : 'Operations Task Center'}
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#17181C]">
              {locale === 'vi' ? 'Lead tập thử mới' : 'New Trial Leads'} ({newLeads.length})
            </h2>
            <Link to="/management/leads" className="text-xs font-semibold underline">
              CRM →
            </Link>
          </div>
          {newLeads.slice(0, 6).map((l) => (
            <div key={l.id} className="p-3 rounded-[10px] bg-[#F7F8FA] flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-[#17181C]">{l.fullName}</p>
                <p className="font-mono-tabular text-[#686D76]">{l.phone}</p>
              </div>
              <StatusBadge status={l.status} locale={locale} />
            </div>
          ))}
        </Surface>

        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#17181C]">
              {locale === 'vi' ? 'Bảo trì & Tác động' : 'Maintenance & Impact'} (
              {openMaint.length + pendingImpacts.length})
            </h2>
            <Link to="/management/maintenance" className="text-xs font-semibold underline">
              {locale === 'vi' ? 'Xử lý →' : 'Manage →'}
            </Link>
          </div>
          {openMaint.map((m) => (
            <div key={m.id} className="p-3 rounded-[10px] bg-[#FDECE9]/70 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#17181C]">{locale === 'vi' ? m.titleVi : m.titleEn}</span>
              <StatusBadge status={m.status} locale={locale} />
            </div>
          ))}
          {pendingOffers.map((o) => (
            <div key={o.id} className="p-3 rounded-[10px] bg-[#FFF7D6] flex items-center justify-between text-xs">
              <span>Waitlist Offer · {o.memberId}</span>
              <span className="font-mono-tabular flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {formatDisplayDateTime(o.expiresAt, locale)}
              </span>
            </div>
          ))}
          {openMaint.length === 0 && pendingOffers.length === 0 && (
            <div className="p-4 text-xs text-[#686D76] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
              <span>{locale === 'vi' ? 'Không có tồn đọng.' : 'Queue clear.'}</span>
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
};
