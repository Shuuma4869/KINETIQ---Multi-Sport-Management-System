import { computeEffectiveSessionCapacity } from '../scheduling/conflicts';
import { addDaysIso, getVnDateKey, parseMs } from '../shared/time';
import { KinetiqDatabaseState } from '../shared/types';

export interface OperationalKpis {
  activeMembersCount: number;
  membersWithValidMembershipCount: number;
  suspendedMembersCount: number;
  currentFacilityOccupancy: number;
  currentZoneOccupancyCount: number;
  todayBookingsCount: number;
  todayClassesCount: number;
  upcomingExpirations7Days: number;
  classFillRatePercent: number;
  attendanceRatePercent: number;
  noShowRatePercent: number;
  operationalEquipmentCount: number;
  totalEquipmentCount: number;
  equipmentAvailabilityPercent: number;
  openMaintenanceCount: number;
  pendingImpactCasesCount: number;
  openLeadsCount: number;
  // Financial KPIs strictly distinguished
  grossInvoicedVnd: number;
  grossCollectedVnd: number;
  totalRefundedVnd: number;
  netCollectedVnd: number;
  outstandingInvoicedVnd: number;
  failedPaymentsCount: number;
}

export interface KpiDateFilter {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;   // YYYY-MM-DD
}

function inDateRange(iso: string, filter?: KpiDateFilter): boolean {
  if (!filter?.dateFrom && !filter?.dateTo) return true;
  const key = getVnDateKey(iso);
  if (filter.dateFrom && key < filter.dateFrom) return false;
  if (filter.dateTo && key > filter.dateTo) return false;
  return true;
}

export function computeOperationalKpis(
  state: KinetiqDatabaseState,
  dateFilter?: KpiDateFilter,
): OperationalKpis {
  const nowIso = state.demoClockIso;
  const todayKey = getVnDateKey(nowIso);
  const in7DaysMs = parseMs(addDaysIso(nowIso, 7));
  const nowMs = parseMs(nowIso);

  const activeMembersCount = state.members.filter((m) => m.status === 'ACTIVE').length;
  const suspendedMembersCount = state.members.filter((m) => m.status === 'SUSPENDED').length;

  const validMemberIds = new Set(
    state.memberships
      .filter(
        (ms) =>
          ms.status === 'ACTIVE' &&
          parseMs(ms.startsAt) <= nowMs &&
          nowMs <= parseMs(ms.endsAt),
      )
      .map((ms) => ms.memberId),
  );
  const membersWithValidMembershipCount = validMemberIds.size;

  // Distinguish physical occupancy (active IN_FACILITY visits & zone accesses) from future booking reservations
  const currentFacilityOccupancy = state.visits.filter((v) => v.status === 'IN_FACILITY').length;
  const currentZoneOccupancyCount = state.zoneAccesses.filter((z) => z.status !== 'EXITED').length;

  const todaySessions = state.sessions.filter(
    (s) => s.status !== 'CANCELLED' && s.status !== 'DRAFT' && getVnDateKey(s.startTime) === todayKey,
  );
  const todaySessionIds = new Set(todaySessions.map((s) => s.id));

  const todayBookingsCount = state.bookings.filter(
    (b) =>
      todaySessionIds.has(b.sessionId) &&
      (b.status === 'CONFIRMED' || b.status === 'ATTENDED'),
  ).length;

  const upcomingExpirations7Days = state.memberships.filter(
    (ms) =>
      ms.status === 'ACTIVE' &&
      parseMs(ms.endsAt) >= nowMs &&
      parseMs(ms.endsAt) <= in7DaysMs,
  ).length;

  // Historical utilization uses configured/allocated snapshot rather than retroactive current maintenance distortion;
  // upcoming/live published sessions use computeEffectiveSessionCapacity (AUD-39).
  const activeWindowEndMs = parseMs(addDaysIso(nowIso, 7));
  const publishedOrCompleted = state.sessions.filter(
    (s) =>
      (s.status === 'PUBLISHED' || s.status === 'COMPLETED') &&
      (dateFilter
        ? inDateRange(s.startTime, dateFilter)
        : parseMs(s.startTime) <= activeWindowEndMs),
  );
  let totalCap = 0;
  let totalBooked = 0;
  for (const s of publishedOrCompleted) {
    const isCompletedOrPast = s.status === 'COMPLETED' || parseMs(s.endTime) < nowMs;
    if (isCompletedOrPast) {
      const snapCap =
        s.allocatedEquipmentIds.length > 0
          ? Math.min(s.configuredCapacity, s.allocatedEquipmentIds.length)
          : s.configuredCapacity;
      const confirmed = state.bookings.filter(
        (b) =>
          b.sessionId === s.id &&
          (b.status === 'CONFIRMED' || b.status === 'ATTENDED' || b.status === 'NO_SHOW'),
      ).length;
      totalCap += snapCap;
      totalBooked += confirmed;
    } else {
      const cap = computeEffectiveSessionCapacity(state, s);
      totalCap += cap.effectiveCapacity;
      totalBooked += cap.confirmedBookings;
    }
  }
  const classFillRatePercent = totalCap > 0 ? Math.round((totalBooked / totalCap) * 100) : 0;

  const scopedSessionIds = new Set(publishedOrCompleted.map((s) => s.id));
  const scopedBookings = dateFilter
    ? state.bookings.filter((b) => scopedSessionIds.has(b.sessionId))
    : state.bookings;

  const attendedCount = scopedBookings.filter((b) => b.status === 'ATTENDED').length;
  const noShowCount = scopedBookings.filter((b) => b.status === 'NO_SHOW').length;
  const excusedCount = scopedBookings.filter((b) => b.status === 'EXCUSED_ABSENCE').length;
  const resolvedAttendanceTotal = attendedCount + noShowCount + excusedCount;
  const attendanceRatePercent =
    resolvedAttendanceTotal > 0 ? Math.round((attendedCount / resolvedAttendanceTotal) * 100) : 0;
  const noShowRatePercent =
    resolvedAttendanceTotal > 0 ? Math.round((noShowCount / resolvedAttendanceTotal) * 100) : 0;

  const totalEquipmentCount = state.equipment.length;
  const operationalEquipmentCount = state.equipment.filter(
    (e) => e.technicalStatus === 'OPERATIONAL',
  ).length;
  const equipmentAvailabilityPercent =
    totalEquipmentCount > 0 ? Math.round((operationalEquipmentCount / totalEquipmentCount) * 100) : 100;

  const openMaintenanceCount = state.maintenanceOrders.filter(
    (m) => m.status !== 'RESOLVED',
  ).length;
  const pendingImpactCasesCount = state.maintenanceImpactCases.filter(
    (c) => c.resolutionStatus === 'PENDING_MANAGER_DECISION',
  ).length;

  const openLeadsCount = state.leads.filter(
    (l) =>
      l.status === 'NEW' ||
      l.status === 'CONTACTED' ||
      l.status === 'TRIAL_SCHEDULED' ||
      l.status === 'TRIAL_COMPLETED',
  ).length;

  const scopedInvoices = state.invoices.filter((inv) => inDateRange(inv.issuedAt, dateFilter));
  const scopedPayments = state.payments.filter((p) => inDateRange(p.createdAt, dateFilter));
  const scopedRefunds = state.refunds.filter((r) => inDateRange(r.createdAt, dateFilter));

  const grossInvoicedVnd = scopedInvoices.reduce((sum, inv) => sum + inv.amountVnd, 0);
  const grossCollectedVnd = scopedPayments
    .filter((p) => p.status === 'SUCCEEDED' || p.status === 'REFUNDED' || p.status === 'PARTIALLY_REFUNDED')
    .reduce((sum, p) => sum + p.amountVnd, 0);
  const totalRefundedVnd = scopedRefunds.reduce((sum, r) => sum + r.amountVnd, 0);
  const netCollectedVnd = Math.max(0, grossCollectedVnd - totalRefundedVnd);
  const outstandingInvoicedVnd = scopedInvoices
    .filter((inv) => inv.status === 'UNPAID' || inv.status === 'FAILED')
    .reduce((sum, inv) => sum + Math.max(0, inv.amountVnd - inv.collectedAmountVnd), 0);
  const failedPaymentsCount = scopedPayments.filter((p) => p.status === 'FAILED').length;

  return {
    activeMembersCount,
    membersWithValidMembershipCount,
    suspendedMembersCount,
    currentFacilityOccupancy,
    currentZoneOccupancyCount,
    todayBookingsCount,
    todayClassesCount: todaySessions.length,
    upcomingExpirations7Days,
    classFillRatePercent,
    attendanceRatePercent,
    noShowRatePercent,
    operationalEquipmentCount,
    totalEquipmentCount,
    equipmentAvailabilityPercent,
    openMaintenanceCount,
    pendingImpactCasesCount,
    openLeadsCount,
    grossInvoicedVnd,
    grossCollectedVnd,
    totalRefundedVnd,
    netCollectedVnd,
    outstandingInvoicedVnd,
    failedPaymentsCount,
  };
}

export function computePlanRevenueBreakdown(
  state: KinetiqDatabaseState,
  dateFilter?: KpiDateFilter,
) {
  const byPlanId = new Map<string, number>();
  for (const inv of state.invoices) {
    if (inv.collectedAmountVnd <= 0) continue;
    if (!inDateRange(inv.issuedAt, dateFilter)) continue;
    const order = state.orders.find((o) => o.id === inv.orderId);
    if (!order) continue;
    const net = Math.max(0, inv.collectedAmountVnd - inv.refundedAmountVnd);
    byPlanId.set(order.planId, (byPlanId.get(order.planId) ?? 0) + net);
  }
  return state.plans.map((plan) => ({
    planId: plan.id,
    nameVi: plan.nameVi,
    nameEn: plan.nameEn,
    netCollectedVnd: byPlanId.get(plan.id) ?? 0,
  }));
}

// Keep backward-compatible alias so existing imports remain unbroken
export const computeDisciplineRevenueBreakdown = computePlanRevenueBreakdown;

export function computeDailyBookingsSeries(state: KinetiqDatabaseState, daysBack = 7) {
  const baseKey = getVnDateKey(state.demoClockIso);
  const baseMs = parseMs(`${baseKey}T00:00:00+07:00`);
  const result: Array<{
    date: string;
    confirmed: number;
    attended: number;
    noShow: number;
    cancelled: number;
  }> = [];

  for (let offset = -daysBack + 1; offset <= 3; offset++) {
    const dayKey = getVnDateKey(new Date(baseMs + offset * 86_400_000).toISOString());
    const daySessionIds = new Set(
      state.sessions.filter((s) => getVnDateKey(s.startTime) === dayKey).map((s) => s.id),
    );
    const dayBookings = state.bookings.filter((b) => daySessionIds.has(b.sessionId));
    result.push({
      date: dayKey.slice(5),
      confirmed: dayBookings.filter((b) => b.status === 'CONFIRMED').length,
      attended: dayBookings.filter((b) => b.status === 'ATTENDED').length,
      noShow: dayBookings.filter((b) => b.status === 'NO_SHOW').length,
      cancelled: dayBookings.filter(
        (b) =>
          b.status === 'CANCELLED_TIMELY' ||
          b.status === 'CANCELLED_LATE' ||
          b.status === 'CANCELLED_BY_CENTER',
      ).length,
    });
  }
  return result;
}
