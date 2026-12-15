import React from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useLocale } from '../../shared/api/clientStore';
import { Button, Surface } from '../../shared/ui/Primitives';
import { MemberLayout } from '../layouts/MemberLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { ProtectedRoute } from './RouteGuards';

import { HomePage } from '../../pages/public/HomePage';
import {
  AboutPage,
  ContactPage,
  DisciplineDetailPage,
  DisciplinesPage,
  FaqPage,
  PlansPage,
  PoliciesPage,
  PublicFacilityPage,
  TimetablePage,
  TrainerDetailPage,
  TrainersPage,
  TrialPage,
} from '../../pages/public/PublicPages';

import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  UnauthorizedPage,
} from '../../pages/auth/AuthPages';

import { CheckoutPage } from '../../pages/member/CheckoutPage';
import {
  MemberAppointmentsPage,
  MemberBookingsPage,
  MemberCheckInPassPage,
  MemberClassDetailPage,
  MemberExplorePage,
  MemberHomePage,
  MemberMembershipDetailPage,
  MemberMembershipsPage,
  MemberNotificationsPage,
  MemberPaymentsPage,
  MemberProfilePage,
  MemberSettingsPage,
  MemberWaitlistPage,
} from '../../pages/member/MemberPages';

import { ManagementDashboardPage, TasksCenterPage } from '../../pages/management/ManagementDashboard';
import {
  LeadsCrmPage,
  MemberDetailPage,
  MembersListPage,
} from '../../pages/management/MembersAndCrmPages';
import {
  DisciplinesAdminPage,
  MembershipsListPage,
  PlanDetailPage,
  PlansListPage,
  ServicesAdminPage,
  StaffAdminPage,
  TrainersAdminPage,
} from '../../pages/management/PlansAndCatalogPages';
import {
  AttendanceManagementPage,
  BookingsManagementPage,
  EquipmentManagementPage,
  MaintenanceImpactPage,
  ManagementFacilityPage,
  RoomsManagementPage,
  ScheduleCalendarPage,
  SessionDetailPage,
  WaitlistManagementPage,
} from '../../pages/management/OperationsPages';

import {
  ReceptionBookingsPage,
  ReceptionCheckInPage,
  ReceptionHomePage,
  ReceptionMembersPage,
  ReceptionSalesPage,
} from '../../pages/reception/ReceptionPages';

import {
  TrainerAppointmentsPage,
  TrainerClassAttendancePage,
  TrainerDashboardPage,
  TrainerProfileIssuePage,
  TrainerSchedulePage,
} from '../../pages/trainer/TrainerPages';

import {
  FinanceDashboardPage,
  InvoicesPage,
  ManagementAuditPage,
  ManagementNotificationsPage,
  PaymentsCollectionPage,
  RefundManagementPage,
  ReportsExportPage,
} from '../../pages/finance/FinancePages';

import { AdminAndDemoControlPage } from '../../pages/admin/AdminPages';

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
    <Routes>
      {/* PUBLIC WEBSITE */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/disciplines" element={<DisciplinesPage />} />
        <Route path="/disciplines/:slug" element={<DisciplineDetailPage />} />
        <Route path="/classes" element={<TimetablePage />} />
        <Route path="/timetable" element={<TimetablePage />} />
        <Route path="/trainers" element={<TrainersPage />} />
        <Route path="/trainers/:id" element={<TrainerDetailPage />} />
        <Route path="/membership-plans" element={<PlansPage />} />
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
        <Route path="bookings" element={<ReceptionBookingsPage />} />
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
        <Route path="profile" element={<TrainerProfileIssuePage />} />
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
        <Route path="reports" element={<ReportsExportPage />} />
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
        <Route path="disciplines" element={<DisciplinesAdminPage />} />
        <Route path="services" element={<ServicesAdminPage />} />
        <Route path="trainers" element={<TrainersAdminPage />} />
        <Route path="staff" element={<StaffAdminPage />} />
        <Route path="facility" element={<ManagementFacilityPage />} />
        <Route path="rooms" element={<RoomsManagementPage />} />
        <Route path="equipment" element={<EquipmentManagementPage />} />
        <Route path="maintenance" element={<MaintenanceImpactPage />} />
        <Route path="attendance" element={<AttendanceManagementPage />} />
        <Route path="finance" element={<FinanceDashboardPage />} />
        <Route path="reports" element={<ReportsExportPage />} />
        <Route path="notifications" element={<ManagementNotificationsPage />} />
        <Route path="audit" element={<ManagementAuditPage />} />
        <Route path="settings" element={<AdminAndDemoControlPage />} />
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
        <Route path="audit" element={<ManagementAuditPage />} />
        <Route path="settings" element={<AdminAndDemoControlPage />} />
      </Route>

      {/* 404 FALLBACK */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
};
