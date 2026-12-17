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
    const cap = Math.max(0, area.capacity);
    const isOverCapacity = cap > 0 ? activeZoneEntries > cap : activeZoneEntries > 0;
    const ratioPercent = cap > 0 ? Math.round((activeZoneEntries / cap) * 100) : activeZoneEntries > 0 ? 100 : 0;
    const colorHex = isOverCapacity
      ? '#B42318'
      : activeZoneEntries === 0
        ? '#F7F8FA'
        : ratioPercent >= 75
          ? '#FFD43B'
          : '#FFF7D6';
    return {
      areaId: area.id,
      areaCode: area.code,
      numerator: activeZoneEntries,
      denominator: cap,
      ratioPercent,
      isOverCapacity,
      hasData: true,
      calculatedAtIso: nowIso,
      colorHex,
      statusLabelVi: isOverCapacity
        ? `Quá tải ${activeZoneEntries}/${cap} người (${ratioPercent}%)`
        : `${activeZoneEntries}/${cap} người đang tập`,
      statusLabelEn: isOverCapacity
        ? `Over capacity ${activeZoneEntries}/${cap} (${ratioPercent}%)`
        : `${activeZoneEntries}/${cap} in zone now`,
      detailVi:
        activeZoneEntries === 0
          ? 'Hiện tại 0 lượt quét vào phân khu (chỉ đếm hiện diện vật lý).'
          : `${activeZoneEntries} lượt hiện diện vật lý đang mở trong phân khu.`,
      detailEn:
        activeZoneEntries === 0
          ? '0 active zone entries right now (strict physical occupancy).'
          : `${activeZoneEntries} active zone access entries currently open.`,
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
      const sesUsed = cap.confirmedBookings + cap.activeHolds + cap.trialAppointmentsCount;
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
        ? '#FFE066'
        : ratioPercent >= 50
          ? '#FFF3B8'
          : '#F7F8FA';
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
      detailVi: `Tính trên ${upcomingAreaSessions.length} buổi tập mở đặt chỗ hôm nay (gồm booking, hold & lịch tập thử).`,
      detailEn: `Computed across ${upcomingAreaSessions.length} upcoming session(s) today (bookings, holds & trials).`,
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
      colorHex: faultyEq > 0 ? '#FFF0C2' : '#EDF7F0',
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
    colorHex: pendingImpactInArea > 0 ? '#FDECE9' : faultyEq > 0 ? '#FFF4D5' : '#F7F8FA',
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
