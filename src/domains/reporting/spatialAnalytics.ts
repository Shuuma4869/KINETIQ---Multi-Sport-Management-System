import { computeEffectiveSessionCapacity } from '../scheduling/conflicts';
import { getVnDateKey, parseMs } from '../shared/time';
import { KinetiqDatabaseState, TrainingArea } from '../shared/types';

export type SpatialOverlayMode =
  | 'STANDARD'
  | 'PHYSICAL_OCCUPANCY'
  | 'BOOKING_UTILIZATION'
  | 'EQUIPMENT_AVAILABILITY'
  | 'MAINTENANCE_IMPACT';

export interface SpatialAreaMetrics {
  areaId: string;
  areaCode: string;
  numerator: number;
  denominator: number;
  ratioPercent: number;
  isOverCapacity?: boolean;
  hasData: boolean;
  calculatedAtIso: string;
  colorHex: string;
  statusLabelVi: string;
  statusLabelEn: string;
  detailVi: string;
  detailEn: string;
}

/**
 * Shared authoritative spatial analytics selector consumed by BOTH 3D Three.js scene
 * and 2D SVG floorplan (AUD-31 & AUD-32). Zero hard-coded percentages or fake fallbacks.
 */
export function computeSpatialAreaMetrics(
  state: KinetiqDatabaseState,
  area: TrainingArea,
  mode: SpatialOverlayMode,
): SpatialAreaMetrics {
  const nowIso = state.demoClockIso;
  const nowMs = parseMs(nowIso);
  const todayKey = getVnDateKey(nowIso);

  if (mode === 'STANDARD') {
    const cap = Math.max(0, area.capacity);
    return {
      areaId: area.id,
      areaCode: area.code,
      numerator: area.areaSqm,
      denominator: cap,
      ratioPercent: 0,
      hasData: true,
      calculatedAtIso: nowIso,
      colorHex: area.spatial3D.color || '#F7F8FA',
      statusLabelVi: `${area.areaSqm} m² · Tối đa ${cap} học viên`,
      statusLabelEn: `${area.areaSqm} sqm · Max ${cap} athletes`,
      detailVi: area.exclusiveForGroupClass
        ? 'Studio chuyên biệt có lớp kính cách âm và kiểm soát suất theo lớp.'
        : 'Không gian tập luyện mở theo giờ hoạt động của trung tâm.',
      detailEn: area.exclusiveForGroupClass
        ? 'Acoustic glass-walled studio with capacity-managed classes.'
        : 'Open architectural training zone within facility operating hours.',
    };
  }

  if (mode === 'PHYSICAL_OCCUPANCY') {
    const activeZoneEntries = state.zoneAccesses.filter(
      (z) => z.areaId === area.id && z.status !== 'EXITED',
    ).length;
    const areaSessionIds = new Set(
      state.sessions.filter((s) => s.areaId === area.id && s.status === 'PUBLISHED').map((s) => s.id),
    );
    const activeGuestArrivals = (state.guestPasses ?? []).filter(
      (gp) => gp.status === 'ARRIVED' && gp.sessionId && areaSessionIds.has(gp.sessionId),
    ).length;
    const activeTrialArrivals = (state.trialAppointments ?? []).filter(
      (t) => t.status === 'ARRIVED' && (t.areaId === area.id || (t.sessionId && areaSessionIds.has(t.sessionId))),
    ).length;
    const totalPhysical = activeZoneEntries + activeGuestArrivals + activeTrialArrivals;
    const cap = Math.max(0, area.capacity);
    const isOverCapacity = cap > 0 ? totalPhysical > cap : totalPhysical > 0;
    const ratioPercent = cap > 0 ? Math.round((totalPhysical / cap) * 100) : totalPhysical > 0 ? 100 : 0;
    const colorHex = isOverCapacity
      ? '#B42318'
      : totalPhysical === 0
        ? '#CBD5E1'
        : ratioPercent >= 75
          ? '#F5B700'
          : '#22C55E';
    return {
      areaId: area.id,
      areaCode: area.code,
      numerator: totalPhysical,
      denominator: cap,
      ratioPercent,
      isOverCapacity,
      hasData: true,
      calculatedAtIso: nowIso,
      colorHex,
      statusLabelVi: isOverCapacity
        ? `Quá tải ${totalPhysical}/${cap} người (${ratioPercent}%)`
        : `${totalPhysical}/${cap} người đang tập`,
      statusLabelEn: isOverCapacity
        ? `Over capacity ${totalPhysical}/${cap} (${ratioPercent}%)`
        : `${totalPhysical}/${cap} in zone now`,
      detailVi:
        totalPhysical === 0
          ? 'Hiện tại 0 lượt hiện diện vật lý trong phân khu (hội viên, khách thử & khách mời).'
          : `${activeZoneEntries} hội viên + ${activeTrialArrivals} khách tập thử + ${activeGuestArrivals} khách mời đang hiện diện.`,
      detailEn:
        totalPhysical === 0
          ? '0 physical arrivals in zone right now (members, trials & guest passes).'
          : `${activeZoneEntries} member(s), ${activeTrialArrivals} trial(s), and ${activeGuestArrivals} guest(s) present.`,
    };
  }

  if (mode === 'BOOKING_UTILIZATION') {
    const upcomingAreaSessions = state.sessions.filter(
      (s) =>
        s.areaId === area.id &&
        s.status === 'PUBLISHED' &&
        getVnDateKey(s.startTime) === todayKey &&
        parseMs(s.endTime) >= nowMs,
    );
    if (upcomingAreaSessions.length === 0) {
      return {
        areaId: area.id,
        areaCode: area.code,
        numerator: 0,
        denominator: 0,
        ratioPercent: 0,
        hasData: false,
        calculatedAtIso: nowIso,
        colorHex: '#F0F1F3',
        statusLabelVi: 'Chưa có lịch lớp hôm nay',
        statusLabelEn: 'No published sessions today',
        detailVi: 'Không có buổi tập mở đặt chỗ hôm nay trong phân khu này (không dùng số giả).',
        detailEn: 'No upcoming published sessions today in this area (explicit zero state).',
      };
    }
    let bookedPlusHeld = 0;
    let totalEffective = 0;
    let overCapacitySessionsCount = 0;
    for (const ses of upcomingAreaSessions) {
      const cap = computeEffectiveSessionCapacity(state, ses);
      const sesUsed =
        cap.confirmedBookings + cap.activeHolds + cap.trialAppointmentsCount + cap.guestPassesCount;
      if (sesUsed > cap.effectiveCapacity) {
        overCapacitySessionsCount += 1;
      }
      bookedPlusHeld += sesUsed;
      totalEffective += cap.effectiveCapacity;
    }
    const isOverCapacity =
      overCapacitySessionsCount > 0 ||
      (totalEffective > 0 ? bookedPlusHeld > totalEffective : bookedPlusHeld > 0);
    const ratioPercent = totalEffective > 0 ? Math.round((bookedPlusHeld / totalEffective) * 100) : bookedPlusHeld > 0 ? 100 : 0;
    const colorHex = isOverCapacity
      ? '#B42318'
      : ratioPercent >= 85
        ? '#F5B700'
        : ratioPercent >= 40
          ? '#FFD43B'
          : ratioPercent > 0
            ? '#22C55E'
            : '#94A3B8';
    return {
      areaId: area.id,
      areaCode: area.code,
      numerator: bookedPlusHeld,
      denominator: totalEffective,
      ratioPercent,
      isOverCapacity,
      hasData: true,
      calculatedAtIso: nowIso,
      colorHex,
      statusLabelVi: isOverCapacity
        ? `Quá tải ${overCapacitySessionsCount} lớp (${bookedPlusHeld}/${totalEffective} chỗ · ${ratioPercent}%)`
        : `${bookedPlusHeld}/${totalEffective} chỗ đã giữ`,
      statusLabelEn: isOverCapacity
        ? `Over capacity on ${overCapacitySessionsCount} class(es) (${bookedPlusHeld}/${totalEffective} · ${ratioPercent}%)`
        : `${bookedPlusHeld}/${totalEffective} seats reserved`,
      detailVi: `Tính trên ${upcomingAreaSessions.length} buổi tập mở đặt chỗ hôm nay (booking, hold, tập thử & khách mời).`,
      detailEn: `Computed across ${upcomingAreaSessions.length} upcoming session(s) today (bookings, holds, trials & guest passes).`,
    };
  }

  const areaEq = state.equipment.filter((e) => e.areaId === area.id);
  const opEq = areaEq.filter((e) => e.technicalStatus === 'OPERATIONAL').length;
  const faultyEq = areaEq.length - opEq;

  if (mode === 'EQUIPMENT_AVAILABILITY') {
    if (areaEq.length === 0) {
      return {
        areaId: area.id,
        areaCode: area.code,
        numerator: 0,
        denominator: 0,
        ratioPercent: 0,
        hasData: false,
        calculatedAtIso: nowIso,
        colorHex: '#F0F1F3',
        statusLabelVi: 'Không gán thiết bị định danh',
        statusLabelEn: 'No tracked machines',
        detailVi: 'Phân khu thảm/tự do không gắn mã máy định danh.',
        detailEn: 'Mat/floor area has no tracked serial-numbered machines.',
      };
    }
    const ratioPercent = Math.round((opEq / areaEq.length) * 100);
    return {
      areaId: area.id,
      areaCode: area.code,
      numerator: opEq,
      denominator: areaEq.length,
      ratioPercent,
      hasData: true,
      calculatedAtIso: nowIso,
      colorHex: faultyEq > 0 ? '#F59E0B' : '#16A34A',
      statusLabelVi: `${opEq}/${areaEq.length} thiết bị sẵn sàng`,
      statusLabelEn: `${opEq}/${areaEq.length} machines ready`,
      detailVi: `${opEq} đạt chuẩn vận hành / ${areaEq.length} thiết bị.`,
      detailEn: `${opEq} operational out of ${areaEq.length} tracked units.`,
    };
  }

  // MAINTENANCE_IMPACT
  const openOrdersInArea = state.maintenanceOrders.filter(
    (m) =>
      m.status !== 'RESOLVED' &&
      areaEq.some((e) => e.id === m.equipmentId),
  ).length;
  const pendingImpactInArea = state.maintenanceImpactCases.filter(
    (c) =>
      c.resolutionStatus === 'PENDING_MANAGER_DECISION' &&
      areaEq.some((e) => e.id === c.equipmentId),
  ).length;
  return {
    areaId: area.id,
    areaCode: area.code,
    numerator: faultyEq + pendingImpactInArea,
    denominator: areaEq.length,
    ratioPercent: areaEq.length > 0 ? Math.round((faultyEq / areaEq.length) * 100) : 0,
    hasData: areaEq.length > 0 || openOrdersInArea > 0,
    calculatedAtIso: nowIso,
    colorHex: pendingImpactInArea > 0 ? '#DC2626' : faultyEq > 0 ? '#F59E0B' : '#16A34A',
    statusLabelVi:
      faultyEq > 0
        ? `${faultyEq} máy bảo trì · ${pendingImpactInArea} case chờ`
        : 'Không có sự cố bảo trì',
    statusLabelEn:
      faultyEq > 0
        ? `${faultyEq} offline · ${pendingImpactInArea} pending cases`
        : 'All systems nominal',
    detailVi: `${openOrdersInArea} phiếu bảo trì mở trong khu vực.`,
    detailEn: `${openOrdersInArea} open maintenance work order(s) in area.`,
  };
}
