import React, { Suspense, lazy, useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useLocale } from '../../shared/api/clientStore';
import { Button, Surface } from '../../shared/ui/Primitives';
import { MemberLayout } from '../layouts/MemberLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { ProtectedRoute } from './RouteGuards';

import { HomePage } from '../../pages/public/HomePage';

function lazyNamed<
  T extends Record<string, any>,
  K extends keyof T,
>(loader: () => Promise<T>, exportName: K) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as React.ComponentType<any> };
  });
}

const loadPublicPages = () => import('../../pages/public/PublicPages');
const AboutPage = lazyNamed(loadPublicPages, 'AboutPage');
const ContactPage = lazyNamed(loadPublicPages, 'ContactPage');
const DisciplineDetailPage = lazyNamed(loadPublicPages, 'DisciplineDetailPage');
const DisciplinesPage = lazyNamed(loadPublicPages, 'DisciplinesPage');
const FaqPage = lazyNamed(loadPublicPages, 'FaqPage');
const PlansPage = lazyNamed(loadPublicPages, 'PlansPage');
const PoliciesPage = lazyNamed(loadPublicPages, 'PoliciesPage');
const PublicFacilityPage = lazyNamed(loadPublicPages, 'PublicFacilityPage');
const TimetablePage = lazyNamed(loadPublicPages, 'TimetablePage');
const TrainerDetailPage = lazyNamed(loadPublicPages, 'TrainerDetailPage');
const TrainersPage = lazyNamed(loadPublicPages, 'TrainersPage');
const TrialPage = lazyNamed(loadPublicPages, 'TrialPage');

const loadAuthPages = () => import('../../pages/auth/AuthPages');
const ForgotPasswordPage = lazyNamed(loadAuthPages, 'ForgotPasswordPage');
const LoginPage = lazyNamed(loadAuthPages, 'LoginPage');
const RegisterPage = lazyNamed(loadAuthPages, 'RegisterPage');
const UnauthorizedPage = lazyNamed(loadAuthPages, 'UnauthorizedPage');

const CheckoutPage = lazyNamed(() => import('../../pages/member/CheckoutPage'), 'CheckoutPage');
const loadMemberPages = () => import('../../pages/member/MemberPages');
const MemberAppointmentsPage = lazyNamed(loadMemberPages, 'MemberAppointmentsPage');
const MemberBookingsPage = lazyNamed(loadMemberPages, 'MemberBookingsPage');
const MemberCheckInPassPage = lazyNamed(loadMemberPages, 'MemberCheckInPassPage');
const MemberClassDetailPage = lazyNamed(loadMemberPages, 'MemberClassDetailPage');
const MemberExplorePage = lazyNamed(loadMemberPages, 'MemberExplorePage');
const MemberHomePage = lazyNamed(loadMemberPages, 'MemberHomePage');
const MemberMembershipDetailPage = lazyNamed(loadMemberPages, 'MemberMembershipDetailPage');
const MemberMembershipsPage = lazyNamed(loadMemberPages, 'MemberMembershipsPage');
const MemberNotificationsPage = lazyNamed(loadMemberPages, 'MemberNotificationsPage');
const MemberPaymentsPage = lazyNamed(loadMemberPages, 'MemberPaymentsPage');
const MemberProfilePage = lazyNamed(loadMemberPages, 'MemberProfilePage');
const MemberSettingsPage = lazyNamed(loadMemberPages, 'MemberSettingsPage');
const MemberWaitlistPage = lazyNamed(loadMemberPages, 'MemberWaitlistPage');

const loadMgmtDashboard = () => import('../../pages/management/ManagementDashboard');
const ManagementDashboardPage = lazyNamed(loadMgmtDashboard, 'ManagementDashboardPage');
const TasksCenterPage = lazyNamed(loadMgmtDashboard, 'TasksCenterPage');

const loadMembersCrm = () => import('../../pages/management/MembersAndCrmPages');
const LeadsCrmPage = lazyNamed(loadMembersCrm, 'LeadsCrmPage');
const MemberDetailPage = lazyNamed(loadMembersCrm, 'MemberDetailPage');
const MembersListPage = lazyNamed(loadMembersCrm, 'MembersListPage');

const loadPlansCatalog = () => import('../../pages/management/PlansAndCatalogPages');
const DisciplinesAdminPage = lazyNamed(loadPlansCatalog, 'DisciplinesAdminPage');
const MembershipsListPage = lazyNamed(loadPlansCatalog, 'MembershipsListPage');
const PlanDetailPage = lazyNamed(loadPlansCatalog, 'PlanDetailPage');
const PlansListPage = lazyNamed(loadPlansCatalog, 'PlansListPage');
const ServicesAdminPage = lazyNamed(loadPlansCatalog, 'ServicesAdminPage');
const StaffAdminPage = lazyNamed(loadPlansCatalog, 'StaffAdminPage');
const TrainersAdminPage = lazyNamed(loadPlansCatalog, 'TrainersAdminPage');

const loadOperations = () => import('../../pages/management/OperationsPages');
const AttendanceManagementPage = lazyNamed(loadOperations, 'AttendanceManagementPage');
const BookingsManagementPage = lazyNamed(loadOperations, 'BookingsManagementPage');
const EquipmentManagementPage = lazyNamed(loadOperations, 'EquipmentManagementPage');
const MaintenanceImpactPage = lazyNamed(loadOperations, 'MaintenanceImpactPage');
const ManagementFacilityPage = lazyNamed(loadOperations, 'ManagementFacilityPage');
const RoomsManagementPage = lazyNamed(loadOperations, 'RoomsManagementPage');
const ScheduleCalendarPage = lazyNamed(loadOperations, 'ScheduleCalendarPage');
const SessionDetailPage = lazyNamed(loadOperations, 'SessionDetailPage');
const WaitlistManagementPage = lazyNamed(loadOperations, 'WaitlistManagementPage');

const loadReception = () => import('../../pages/reception/ReceptionPages');
const ReceptionBookingsPage = lazyNamed(loadReception, 'ReceptionBookingsPage');
const ReceptionCheckInPage = lazyNamed(loadReception, 'ReceptionCheckInPage');
const ReceptionHomePage = lazyNamed(loadReception, 'ReceptionHomePage');
const ReceptionMembersPage = lazyNamed(loadReception, 'ReceptionMembersPage');
const ReceptionSalesPage = lazyNamed(loadReception, 'ReceptionSalesPage');

const loadTrainer = () => import('../../pages/trainer/TrainerPages');
const TrainerAppointmentsPage = lazyNamed(loadTrainer, 'TrainerAppointmentsPage');
const TrainerClassAttendancePage = lazyNamed(loadTrainer, 'TrainerClassAttendancePage');
const TrainerDashboardPage = lazyNamed(loadTrainer, 'TrainerDashboardPage');
const TrainerProfileIssuePage = lazyNamed(loadTrainer, 'TrainerProfileIssuePage');
const TrainerSchedulePage = lazyNamed(loadTrainer, 'TrainerSchedulePage');

const loadFinance = () => import('../../pages/finance/FinancePages');
const FinanceDashboardPage = lazyNamed(loadFinance, 'FinanceDashboardPage');
const InvoicesPage = lazyNamed(loadFinance, 'InvoicesPage');
const ManagementAuditPage = lazyNamed(loadFinance, 'ManagementAuditPage');
const ManagementNotificationsPage = lazyNamed(loadFinance, 'ManagementNotificationsPage');
const PaymentsCollectionPage = lazyNamed(loadFinance, 'PaymentsCollectionPage');
const RefundManagementPage = lazyNamed(loadFinance, 'RefundManagementPage');
const ReportsExportPage = lazyNamed(loadFinance, 'ReportsExportPage');

const loadReceptionEnterprise = () => import('../../pages/reception/ReceptionEnterprisePages');
const ReceptionDocumentsAndLockersPage = lazyNamed(loadReceptionEnterprise, 'ReceptionDocumentsAndLockersPage');
const ReceptionShiftHandoverPage = lazyNamed(loadReceptionEnterprise, 'ReceptionShiftHandoverPage');

const loadFinanceEnterprise = () => import('../../pages/finance/FinanceEnterprisePages');
const FinanceAccountingBooksPage = lazyNamed(loadFinanceEnterprise, 'FinanceAccountingBooksPage');
const FinanceTaxAndDeferredPage = lazyNamed(loadFinanceEnterprise, 'FinanceTaxAndDeferredPage');
const FinancePnlAndReceivablesPage = lazyNamed(
  () => import('../../pages/finance/FinancePnlAndReceivablesPage'),
  'FinancePnlAndReceivablesPage',
);
const AdminGovernancePage = lazyNamed(
  () => import('../../pages/admin/AdminGovernancePage'),
  'AdminGovernancePage',
);

const loadManagerEnterprise = () => import('../../pages/management/ManagerEnterprisePages');
const ManagerHrAndRetentionPage = lazyNamed(loadManagerEnterprise, 'ManagerHrAndRetentionPage');

const loadTrainerEnterprise = () => import('../../pages/trainer/TrainerEnterprisePages');
const TrainerAssessmentsAndPayrollPage = lazyNamed(loadTrainerEnterprise, 'TrainerAssessmentsAndPayrollPage');

const AdminAndDemoControlPage = lazyNamed(() => import('../../pages/admin/AdminPages'), 'AdminAndDemoControlPage');
const AccountSecurityPage = lazyNamed(() => import('../../pages/shared/AccountSecurityPage'), 'AccountSecurityPage');
const CenterSettingsPage = lazyNamed(() => import('../../pages/management/CenterSettingsPage'), 'CenterSettingsPage');
const MembershipCollectionPage = lazyNamed(
  () => import('../../pages/public/MembershipCollectionPage'),
  'MembershipCollectionPage',
);
const MembershipIdentityManagementPage = lazyNamed(
  () => import('../../pages/management/MembershipIdentityManagementPage'),
  'MembershipIdentityManagementPage',
);

const RouteFallback: React.FC = () => {
  const locale = useLocale();
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 gap-4" role="status" aria-live="polite">
      <div className="w-full max-w-md space-y-2.5 animate-pulse">
        <div className="h-3 w-28 rounded bg-[#E2E4E8]" />
        <div className="h-7 w-3/4 rounded bg-[#E2E4E8]" />
        <div className="h-24 w-full rounded-[14px] bg-white border border-[#E2E4E8]" />
      </div>
      <div className="px-4 py-2 rounded-xl bg-white border border-[#E2E4E8] text-xs font-medium text-[#686D76]">
        {locale === 'vi' ? 'Đang tải phân hệ...' : 'Loading workspace...'}
      </div>
    </div>
  );
};

const RouteChromeSync: React.FC = () => {
  const { pathname } = useLocation();
  const locale = useLocale();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  useEffect(() => {
    document.documentElement.lang = locale;
    const viMap: Array<[RegExp, string]> = [
      [/^\/$/, 'KINETIQ — Hệ sinh thái Thể thao Đa bộ môn Flagship'],
      [/^\/disciplines/, 'Bộ môn & Dịch vụ · KINETIQ'],
      [/^\/timetable/, 'Lịch tập & Lớp học · KINETIQ'],
      [/^\/trainers/, 'Đội ngũ Huấn luyện viên · KINETIQ'],
      [/^\/membership-plans/, 'Gói hội viên & Bảng giá · KINETIQ'],
      [/^\/membership-collection/, 'Bộ sưu tập Thẻ 3D & Hạng đặc quyền · KINETIQ'],
      [/^\/facility/, 'Không gian 3D/2D Flagship 1.180 m² · KINETIQ'],
      [/^\/trial/, 'Đăng ký tập thử miễn phí · KINETIQ'],
      [/^\/login|^\/register|^\/forgot-password/, 'Đăng nhập & Tài khoản · KINETIQ'],
      [/^\/member/, 'Cổng Hội viên · KINETIQ'],
      [/^\/reception/, 'Bàn Lễ tân & Check-in · KINETIQ'],
      [/^\/trainer/, 'Không gian Huấn luyện viên · KINETIQ'],
      [/^\/finance/, 'Kế toán & Tài chính · KINETIQ'],
      [/^\/management/, 'Điều hành Trung tâm · KINETIQ'],
      [/^\/admin/, 'Quản trị Hệ thống · KINETIQ'],
    ];
    const enMap: Array<[RegExp, string]> = [
      [/^\/$/, 'KINETIQ — Multi-Sport Flagship Athletic Ecosystem'],
      [/^\/disciplines/, 'Disciplines & Protocols · KINETIQ'],
      [/^\/timetable/, 'Weekly Timetable · KINETIQ'],
      [/^\/trainers/, 'Certified Coaches · KINETIQ'],
      [/^\/membership-plans/, 'Membership Plans · KINETIQ'],
      [/^\/membership-collection/, '3D Card Tiers & Privileges · KINETIQ'],
      [/^\/facility/, 'Interactive 3D/2D Facility Tour · KINETIQ'],
      [/^\/trial/, 'Book a Free Trial · KINETIQ'],
      [/^\/login|^\/register|^\/forgot-password/, 'Account Sign In · KINETIQ'],
      [/^\/member/, 'Member Portal · KINETIQ'],
      [/^\/reception/, 'Front Desk & Reception · KINETIQ'],
      [/^\/trainer/, 'Coach Workspace · KINETIQ'],
      [/^\/finance/, 'Corporate Finance · KINETIQ'],
      [/^\/management/, 'Center Management · KINETIQ'],
      [/^\/admin/, 'System Administration · KINETIQ'],
    ];
    const matched = (locale === 'vi' ? viMap : enMap).find(([rx]) => rx.test(pathname));
    document.title = matched ? matched[1] : 'KINETIQ — Multi-Sport Management System';
  }, [pathname, locale]);

  return null;
};

const NotFoundPage: React.FC = () => {
  const locale = useLocale();
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <Surface className="p-8 max-w-md text-center space-y-4">
        <p className="font-mono-tabular text-xs font-bold text-[#686D76]">HTTP 404</p>
        <h1 className="font-display font-extrabold text-2xl text-[#17181C]">
          {locale === 'vi' ? 'Không tìm thấy đường dẫn' : 'Route Not Found'}
        </h1>
        <Link to="/">
          <Button variant="solar">{locale === 'vi' ? 'Về trang chủ' : 'Back to Home'}</Button>
        </Link>
      </Surface>
    </div>
  );
};

export const AppRouter: React.FC = () => {
  return (
    <Suspense fallback={<RouteFallback />}>
      <RouteChromeSync />
      <Routes>
      {/* PUBLIC WEBSITE */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/disciplines" element={<DisciplinesPage />} />
        <Route path="/disciplines/:slug" element={<DisciplineDetailPage />} />
        <Route path="/classes" element={<Navigate to="/timetable" replace />} />
        <Route path="/schedule" element={<Navigate to="/timetable" replace />} />
        <Route path="/timetable" element={<TimetablePage />} />
        <Route path="/trainers" element={<TrainersPage />} />
        <Route path="/trainers/:id" element={<TrainerDetailPage />} />
        <Route path="/plans" element={<Navigate to="/membership-plans" replace />} />
        <Route path="/pricing" element={<Navigate to="/membership-plans" replace />} />
        <Route path="/membership-plans" element={<PlansPage />} />
        <Route path="/cards" element={<Navigate to="/membership-collection" replace />} />
        <Route path="/membership-collection" element={<MembershipCollectionPage />} />
        <Route path="/facility" element={<PublicFacilityPage />} />
        <Route path="/trial" element={<TrialPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
      </Route>

      {/* MEMBER PORTAL (STRICTLY MEMBER) */}
      <Route
        path="/member"
        element={
          <ProtectedRoute allowedRoles={['MEMBER']}>
            <MemberLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<MemberHomePage />} />
        <Route path="explore" element={<MemberExplorePage />} />
        <Route path="classes/:id" element={<MemberClassDetailPage />} />
        <Route path="bookings" element={<MemberBookingsPage />} />
        <Route path="waitlist" element={<MemberWaitlistPage />} />
        <Route path="appointments" element={<MemberAppointmentsPage />} />
        <Route path="memberships" element={<MemberMembershipsPage />} />
        <Route path="memberships/:id" element={<MemberMembershipDetailPage />} />
        <Route path="collection" element={<MembershipCollectionPage memberPortalMode />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="payments" element={<MemberPaymentsPage />} />
        <Route path="check-in" element={<MemberCheckInPassPage />} />
        <Route path="notifications" element={<MemberNotificationsPage />} />
        <Route path="profile" element={<MemberProfilePage />} />
        <Route path="settings" element={<MemberSettingsPage />} />
      </Route>

      {/* RECEPTION FRONT DESK (STRICTLY RECEPTIONIST) */}
      <Route
        path="/reception"
        element={
          <ProtectedRoute allowedRoles={['RECEPTIONIST']}>
            <WorkspaceLayout mode="RECEPTION" />
          </ProtectedRoute>
        }
      >
        <Route index element={<ReceptionHomePage />} />
        <Route path="check-in" element={<ReceptionCheckInPage />} />
        <Route path="members" element={<ReceptionMembersPage />} />
        <Route path="members/:id" element={<MemberDetailPage />} />
        <Route path="leads" element={<LeadsCrmPage />} />
        <Route path="sales" element={<ReceptionSalesPage />} />
        <Route path="documents" element={<ReceptionDocumentsAndLockersPage />} />
        <Route path="shift-handover" element={<ReceptionShiftHandoverPage />} />
        <Route path="bookings" element={<ReceptionBookingsPage />} />
        <Route path="account" element={<AccountSecurityPage />} />
      </Route>

      {/* TRAINER WORKSPACE (STRICTLY TRAINER) */}
      <Route
        path="/trainer"
        element={
          <ProtectedRoute allowedRoles={['TRAINER']}>
            <WorkspaceLayout mode="TRAINER" />
          </ProtectedRoute>
        }
      >
        <Route index element={<TrainerDashboardPage />} />
        <Route path="schedule" element={<TrainerSchedulePage />} />
        <Route path="classes/:id" element={<TrainerClassAttendancePage />} />
        <Route path="attendance" element={<TrainerDashboardPage />} />
        <Route path="appointments" element={<TrainerAppointmentsPage />} />
        <Route path="assessments" element={<TrainerAssessmentsAndPayrollPage />} />
        <Route path="profile" element={<TrainerProfileIssuePage />} />
        <Route path="account" element={<AccountSecurityPage />} />
      </Route>

      {/* FINANCE WORKSPACE (STRICTLY ACCOUNTANT) */}
      <Route
        path="/finance"
        element={
          <ProtectedRoute allowedRoles={['ACCOUNTANT']}>
            <WorkspaceLayout mode="FINANCE" />
          </ProtectedRoute>
        }
      >
        <Route index element={<FinanceDashboardPage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="payments" element={<PaymentsCollectionPage />} />
        <Route path="refunds" element={<RefundManagementPage />} />
        <Route path="books" element={<FinanceAccountingBooksPage />} />
        <Route path="tax-deferred" element={<FinanceTaxAndDeferredPage />} />
        <Route path="pnl" element={<FinancePnlAndReceivablesPage />} />
        <Route path="reports" element={<ReportsExportPage />} />
        <Route path="account" element={<AccountSecurityPage />} />
      </Route>

      {/* MANAGEMENT WORKSPACE (STRICTLY MANAGER) */}
      <Route
        path="/management"
        element={
          <ProtectedRoute allowedRoles={['MANAGER']}>
            <WorkspaceLayout mode="MANAGEMENT" />
          </ProtectedRoute>
        }
      >
        <Route index element={<ManagementDashboardPage />} />
        <Route path="tasks" element={<TasksCenterPage />} />
        <Route path="schedule" element={<ScheduleCalendarPage />} />
        <Route path="sessions/:id" element={<SessionDetailPage />} />
        <Route path="bookings" element={<BookingsManagementPage />} />
        <Route path="waitlist" element={<WaitlistManagementPage />} />
        <Route path="members" element={<MembersListPage />} />
        <Route path="members/:id" element={<MemberDetailPage />} />
        <Route path="leads" element={<LeadsCrmPage />} />
        <Route path="plans" element={<PlansListPage />} />
        <Route path="plans/:id" element={<PlanDetailPage />} />
        <Route path="memberships" element={<MembershipsListPage />} />
        <Route path="membership-identity" element={<MembershipIdentityManagementPage />} />
        <Route path="disciplines" element={<DisciplinesAdminPage />} />
        <Route path="services" element={<ServicesAdminPage />} />
        <Route path="trainers" element={<TrainersAdminPage />} />
        <Route path="hr-kpi" element={<ManagerHrAndRetentionPage />} />
        <Route path="staff" element={<StaffAdminPage />} />
        <Route path="spatial" element={<Navigate to="/management/facility" replace />} />
        <Route path="facility" element={<ManagementFacilityPage />} />
        <Route path="rooms" element={<RoomsManagementPage />} />
        <Route path="equipment" element={<EquipmentManagementPage />} />
        <Route path="maintenance" element={<MaintenanceImpactPage />} />
        <Route path="attendance" element={<AttendanceManagementPage />} />
        <Route path="finance" element={<FinanceDashboardPage />} />
        <Route path="invoices" element={<InvoicesPage />} />
        <Route path="payments" element={<PaymentsCollectionPage />} />
        <Route path="refunds" element={<RefundManagementPage />} />
        <Route path="finance-books" element={<FinanceAccountingBooksPage />} />
        <Route path="tax-deferred" element={<FinanceTaxAndDeferredPage />} />
        <Route path="finance-pnl" element={<FinancePnlAndReceivablesPage />} />
        <Route path="reports" element={<ReportsExportPage />} />
        <Route path="notifications" element={<ManagementNotificationsPage />} />
        <Route path="audit" element={<ManagementAuditPage />} />
        <Route path="settings" element={<CenterSettingsPage />} />
        <Route path="account" element={<AccountSecurityPage />} />
      </Route>

      {/* SYSTEM ADMIN & DEMO RUNNER WORKSPACE (STRICTLY SYSTEM_ADMIN) */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['SYSTEM_ADMIN']}>
            <WorkspaceLayout mode="ADMIN" />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminAndDemoControlPage />} />
        <Route path="staff" element={<StaffAdminPage />} />
        <Route path="governance" element={<AdminGovernancePage />} />
        <Route path="audit" element={<ManagementAuditPage />} />
        <Route path="settings" element={<CenterSettingsPage />} />
        <Route path="account" element={<AccountSecurityPage />} />
      </Route>

      {/* 404 FALLBACK */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </Suspense>
  );
};
