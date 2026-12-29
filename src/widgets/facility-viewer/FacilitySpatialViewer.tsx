import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Box, Layers, MapPin, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { formatDisplayDateTime, parseMs } from '../../domains/shared/time';
import { EquipmentItem, TrainingArea } from '../../domains/shared/types';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { SelectField } from '../../shared/ui/Controls';
import { Button, StatusBadge, Surface } from '../../shared/ui/Primitives';
import { ARCHITECTURAL_AMENITIES } from './spatial/model/canonicalFacility';
import { FloorPlan2D } from './FloorPlan2D';

const ThreeFacilityScene = lazy(() =>
  import('./ThreeFacilityScene').then((m) => ({ default: m.ThreeFacilityScene })),
);

interface FacilitySpatialViewerProps {
  managementMode?: boolean;
}

export const FacilitySpatialViewer: React.FC<FacilitySpatialViewerProps> = ({
  managementMode = false,
}) => {
  const locale = useLocale();
  const { db } = useKinetiqStore();
  const currentAccount = useCurrentAccount();

  const isInternalRole =
    managementMode ||
    currentAccount?.role === 'MANAGER' ||
    currentAccount?.role === 'SYSTEM_ADMIN' ||
    currentAccount?.role === 'RECEPTIONIST' ||
    currentAccount?.role === 'TRAINER' ||
    currentAccount?.role === 'ACCOUNTANT';
  const isManagerRole = currentAccount?.role === 'MANAGER';

  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [overlayMode, setOverlayMode] = useState<SpatialOverlayMode>(() =>
    isInternalRole ? 'BOOKING_UTILIZATION' : 'STANDARD',
  );
  const [lastDataOverlay, setLastDataOverlay] = useState<Exclude<SpatialOverlayMode, 'STANDARD'>>('BOOKING_UTILIZATION');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string>('area_pilates');
  const [selectedAreaFlyNonce, setSelectedAreaFlyNonce] = useState(0);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>(
    isInternalRole ? 'eq_ref_08' : null,
  );

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  const selectedArea = db.areas.find((a) => a.id === selectedAreaId) ?? db.areas[0];
  const selectedAmenity = selectedRoomId
    ? ARCHITECTURAL_AMENITIES.find((a) => a.id === selectedRoomId) ?? null
    : null;
  const selectedEquipment = selectedEquipmentId
    ? db.equipment.find((e) => e.id === selectedEquipmentId) ?? null
    : null;

  const selectedMetric = computeSpatialAreaMetrics(db, selectedArea, overlayMode);

  const nowMs = parseMs(db.demoClockIso);
  const areaSessions = db.sessions
    .filter(
      (s) =>
        s.areaId === selectedArea.id &&
        s.status === 'PUBLISHED' &&
        parseMs(s.endTime) >= nowMs,
    )
    .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))
    .slice(0, 4);

  const areaEquipments = db.equipment.filter((e) => e.areaId === selectedArea.id);
  const operationalCount = areaEquipments.filter((e) => e.technicalStatus === 'OPERATIONAL').length;

  const handleSelectArea = (area: TrainingArea, flyCamera = false) => {
    setSelectedRoomId(null);
    setSelectedAreaId(area.id);
    setSelectedEquipmentId(null);
    if (flyCamera) setSelectedAreaFlyNonce((n) => n + 1);
  };

  const handleOverlayChange = (next: SpatialOverlayMode) => {
    if (next !== 'STANDARD') setLastDataOverlay(next);
    setOverlayMode(next);
  };

  const toggleOverlayOnOff = () => {
    if (overlayMode === 'STANDARD') {
      setOverlayMode(lastDataOverlay);
    } else {
      setLastDataOverlay(overlayMode);
      setOverlayMode('STANDARD');
    }
  };

  const handleSelectEquipment = (eq: EquipmentItem) => {
    setSelectedRoomId(null);
    setSelectedEquipmentId(eq.id);
    setSelectedAreaId(eq.areaId);
  };

  const handleSelectRoom = (roomId: string | null) => {
    setSelectedRoomId(roomId);
    if (roomId) setSelectedEquipmentId(null);
  };

  const overlayOptions = isInternalRole
    ? [
        {
          value: 'STANDARD',
          label: locale === 'vi' ? 'Chế độ kiến trúc chuẩn' : 'Standard Architectural View',
        },
        {
          value: 'BOOKING_UTILIZATION',
          label: locale === 'vi' ? 'Công suất đặt lịch hôm nay' : 'Booking Utilization',
        },
        {
          value: 'PHYSICAL_OCCUPANCY',
          label: locale === 'vi' ? 'Hiện diện thực tế tại khu' : 'Live Zone Occupancy',
        },
        {
          value: 'EQUIPMENT_AVAILABILITY',
          label: locale === 'vi' ? 'Tình trạng thiết bị' : 'Equipment Readiness',
        },
        {
          value: 'MAINTENANCE_IMPACT',
          label: locale === 'vi' ? 'Tác động bảo trì' : 'Maintenance Impact',
        },
      ]
    : [
        {
          value: 'STANDARD',
          label: locale === 'vi' ? 'Khám phá kiến trúc Studio' : 'Studio Architectural View',
        },
        {
          value: 'BOOKING_UTILIZATION',
          label: locale === 'vi' ? 'Mức độ chỗ trống hôm nay' : "Today's Class Availability",
        },
      ];

  const legendItems =
    overlayMode === 'STANDARD'
      ? [
          { color: '#BC8E5B', label: locale === 'vi' ? 'Gỗ tự nhiên / Thảm tập' : 'Natural Oak / Mat' },
          { color: '#FFD43B', label: locale === 'vi' ? 'Viền Solar vùng chọn' : 'Selected Zone Rim' },
          { color: '#B42318', label: locale === 'vi' ? 'Máy tạm bảo trì' : 'Unit Under Maintenance' },
        ]
      : overlayMode === 'PHYSICAL_OCCUPANCY' || overlayMode === 'BOOKING_UTILIZATION'
        ? [
            { color: '#22C55E', label: locale === 'vi' ? 'Còn nhiều chỗ (<40%)' : 'Healthy Load (<40%)' },
            { color: '#FFD43B', label: locale === 'vi' ? 'Đang sôi động (40–84%)' : 'Moderate (40–84%)' },
            { color: '#F5B700', label: locale === 'vi' ? 'Gần đầy / Cao điểm (85–100%)' : 'Peak Load (85–100%)' },
            { color: '#B42318', label: locale === 'vi' ? 'Quá tải (>100%)' : 'Over Capacity (>100%)' },
          ]
        : [
            { color: '#16A34A', label: locale === 'vi' ? '100% sẵn sàng' : '100% Operational' },
            { color: '#F59E0B', label: locale === 'vi' ? 'Thiếu 1+ máy bảo trì' : 'Maintenance Offset' },
            { color: '#DC2626', label: locale === 'vi' ? 'Có tác động lịch lớp' : 'Session Impact Alert' },
          ];

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F8F7F4] p-4 sm:p-6 overflow-y-auto space-y-4'
          : 'space-y-4'
      }
    >
      {/* Unified Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {db.areas.map((area) => {
            const active = area.id === selectedArea.id;
            return (
              <button
                key={area.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectArea(area, true)}
                className={`h-10 px-4 rounded-[10px] text-xs sm:text-sm font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#17181C] text-white border-[#17181C]'
                    : 'bg-white text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                }`}
              >
                {locale === 'vi' ? area.nameVi : area.nameEn}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-overlay-toggle="true"
            aria-pressed={overlayMode !== 'STANDARD'}
            onClick={toggleOverlayOnOff}
            className={`h-10 px-3.5 rounded-[10px] text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              overlayMode !== 'STANDARD'
                ? 'bg-[#FFF4D5] text-[#17181C] border-[#F5B700]/65'
                : 'bg-white text-[#565B64] border-[#E2E4E8] hover:bg-[#F0F1F3]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {overlayMode !== 'STANDARD'
                ? locale === 'vi'
                  ? 'Lớp phủ: Bật'
                  : 'Overlay: ON'
                : locale === 'vi'
                  ? 'Lớp phủ: Tắt'
                  : 'Overlay: OFF'}
            </span>
          </button>

          <SelectField
            ariaLabel={locale === 'vi' ? 'Lớp hiển thị không gian' : 'Spatial display mode'}
            value={overlayMode}
            onChange={(v) => handleOverlayChange(v as SpatialOverlayMode)}
            className="w-full sm:w-64"
            options={overlayOptions}
          />

          <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
            <button
              type="button"
              aria-pressed={viewMode === '3D'}
              onClick={() => setViewMode('3D')}
              className={`h-9 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === '3D' ? 'bg-white text-[#17181C] shadow-xs' : 'text-[#565B64]'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === '2D'}
              onClick={() => setViewMode('2D')}
              className={`h-9 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === '2D' ? 'bg-white text-[#17181C] shadow-xs' : 'text-[#565B64]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>2D</span>
            </button>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setInspectorCollapsed((v) => !v)}
            aria-label={inspectorCollapsed ? (locale === 'vi' ? 'Hiện bảng chi tiết' : 'Show inspector') : (locale === 'vi' ? 'Thu gọn bảng chi tiết' : 'Hide inspector')}
            title={inspectorCollapsed ? (locale === 'vi' ? 'Hiện bảng chi tiết' : 'Show inspector') : (locale === 'vi' ? 'Thu gọn bảng chi tiết' : 'Hide inspector')}
          >
            {inspectorCollapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? (locale === 'vi' ? 'Thu gọn khung xem' : 'Collapse viewer') : (locale === 'vi' ? 'Mở rộng khung xem' : 'Expand viewer')}
            title={isFullscreen ? (locale === 'vi' ? 'Thu gọn khung xem' : 'Collapse viewer') : (locale === 'vi' ? 'Mở rộng khung xem' : 'Expand viewer')}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden md:inline text-xs">
              {isFullscreen ? (locale === 'vi' ? 'Thu gọn' : 'Collapse') : (locale === 'vi' ? 'Mở rộng' : 'Expand')}
            </span>
          </Button>
        </div>
      </div>

      {/* Single Dynamic Synchronized Legend Strip */}
      <div className="px-4 py-2.5 rounded-[12px] bg-white border border-[#E2E4E8] flex flex-wrap items-center justify-between gap-3 text-xs text-[#494D56]">
        <div className="flex flex-wrap items-center gap-4">
          {legendItems.map((it) => (
            <span key={it.label} className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-3 rounded-xs border border-[#17181C]/15 inline-block shrink-0" style={{ backgroundColor: it.color }} />
              {it.label}
            </span>
          ))}
        </div>
        <span className="font-mono-tabular text-[11px] text-[#686D76]">
          {locale === 'vi' ? 'Diện tích & Sức chứa chuẩn xác · Cập nhật:' : 'Authoritative Space Telemetry · Updated:'}{' '}
          {formatDisplayDateTime(selectedMetric.calculatedAtIso, locale)}
        </span>
      </div>

      {/* Main Spatial Canvas + Synchronized Resource Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={inspectorCollapsed ? 'xl:col-span-12' : 'xl:col-span-8 2xl:col-span-9'}>
          {viewMode === '3D' ? (
            <Suspense
              fallback={
                <div className="h-[560px] rounded-[16px] bg-[#17181C] border border-[#25272C] flex items-center justify-center text-sm text-[#9EA3AE]">
                  {locale === 'vi' ? 'Đang tải không gian 3D tương tác...' : 'Loading interactive 3D space...'}
                </div>
              }
            >
              <ThreeFacilityScene
                selectedAreaId={selectedArea.id}
                selectedAreaFlyNonce={selectedAreaFlyNonce}
                selectedEquipmentId={selectedEquipmentId}
                selectedRoomId={selectedRoomId}
                onSelectArea={(area) => handleSelectArea(area, false)}
                onSelectEquipment={handleSelectEquipment}
                onSelectRoom={handleSelectRoom}
                overlayMode={overlayMode}
                onFallbackTo2D={() => setViewMode('2D')}
                locale={locale}
              />
            </Suspense>
          ) : (
            <FloorPlan2D
              selectedAreaId={selectedArea.id}
              selectedEquipmentId={selectedEquipmentId}
              selectedRoomId={selectedRoomId}
              onSelectArea={handleSelectArea}
              onSelectEquipment={handleSelectEquipment}
              onSelectRoom={handleSelectRoom}
              overlayMode={overlayMode}
              locale={locale}
            />
          )}
        </div>

        {/* Synchronized Inspector Panel (Supports Both 5 Training Studios & 5 Architectural Amenities) */}
        {!inspectorCollapsed && (
          <Surface className="xl:col-span-4 2xl:col-span-3 p-5 sm:p-6 space-y-5">
            {selectedAmenity ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs uppercase tracking-wider text-[#9A6700] font-bold">
                      {selectedAmenity.code} · {selectedAmenity.areaSqm} m²
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedRoomId(null)}
                      className="text-xs font-semibold text-[#565B64] hover:text-[#17181C] underline cursor-pointer"
                    >
                      {locale === 'vi' ? 'Xem khu tập' : 'Training zones'}
                    </button>
                  </div>
                  <h3 className="font-display font-bold text-xl text-[#17181C] mt-1">
                    {locale === 'vi' ? selectedAmenity.titleVi : selectedAmenity.titleEn}
                  </h3>
                  <p className="text-xs font-medium text-[#565B64] mt-0.5">
                    {locale === 'vi' ? selectedAmenity.subtitleVi : selectedAmenity.subtitleEn}
                  </p>
                  <p className="text-sm text-[#494D56] mt-2 leading-relaxed">
                    {locale === 'vi' ? selectedAmenity.descriptionVi : selectedAmenity.descriptionEn}
                  </p>
                </div>

                <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#17181C]">
                    {locale === 'vi' ? 'Tiện ích kiến trúc nổi bật' : 'Architectural Highlights'}
                  </p>
                  <ul className="space-y-1.5 text-xs text-[#494D56]">
                    {(locale === 'vi' ? selectedAmenity.highlightsVi : selectedAmenity.highlightsEn).map((hl) => (
                      <li key={hl} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F5B700] mt-1.5 shrink-0" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#E9EAEE] space-y-2">
                  <p className="text-xs font-semibold text-[#17181C]">
                    {locale === 'vi' ? 'Chuyển nhanh khu tiện ích (330 m²)' : 'Switch Amenity Suite (330 m²)'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ARCHITECTURAL_AMENITIES.map((am) => (
                      <button
                        key={am.id}
                        type="button"
                        onClick={() => setSelectedRoomId(am.id)}
                        className={`px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold border cursor-pointer transition-colors ${
                          am.id === selectedAmenity.id
                            ? 'bg-[#17181C] text-[#FFD43B] border-[#17181C]'
                            : 'bg-white text-[#494D56] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                        }`}
                      >
                        {locale === 'vi' ? am.titleVi.split('&')[0].trim() : am.titleEn.split('&')[0].trim()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
            <>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-xs uppercase tracking-wider text-[#686D76]">
                  {selectedArea.code} · {selectedArea.areaSqm} m²
                </span>
                <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                  {locale === 'vi' ? 'Sức chứa' : 'Cap'}: {selectedArea.capacity}
                </span>
              </div>
              <h3 className="font-display font-bold text-xl text-[#17181C] mt-1">
                {locale === 'vi' ? selectedArea.nameVi : selectedArea.nameEn}
              </h3>
              <p className="text-sm text-[#686D76] mt-1 leading-relaxed">
                {locale === 'vi' ? selectedArea.descriptionVi : selectedArea.descriptionEn}
              </p>

              {/* Metric Summary Readout */}
              <div
                className={`mt-3 p-3.5 rounded-[12px] border space-y-1 ${
                  selectedMetric.isOverCapacity
                    ? 'bg-[#FDECE9] border-[#B42318]/40'
                    : 'bg-[#F7F8FA] border-[#E2E4E8]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${selectedMetric.isOverCapacity ? 'text-[#B42318]' : 'text-[#17181C]'}`}>
                    {locale === 'vi' ? selectedMetric.statusLabelVi : selectedMetric.statusLabelEn}
                  </span>
                  {selectedMetric.hasData && overlayMode !== 'STANDARD' && (
                    <span
                      className={`font-mono-tabular font-bold ${
                        selectedMetric.isOverCapacity ? 'text-[#B42318]' : 'text-[#17181C]'
                      }`}
                    >
                      {selectedMetric.ratioPercent}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi' ? selectedMetric.detailVi : selectedMetric.detailEn}
                </p>
              </div>
            </div>

            {areaEquipments.length > 0 && (
              <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-[#17181C]">
                    {locale === 'vi' ? 'Thiết bị trong khu vực' : 'Zone Stations'}
                  </span>
                  <span className="font-mono-tabular text-[#686D76]">
                    {operationalCount}/{areaEquipments.length}{' '}
                    {locale === 'vi' ? 'sẵn sàng' : 'ready'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {areaEquipments.map((eq) => {
                    const isSel = eq.id === selectedEquipmentId;
                    const isMaint = eq.technicalStatus !== 'OPERATIONAL';
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => handleSelectEquipment(eq)}
                        className={`px-3 py-2 rounded-[10px] border text-left transition-colors cursor-pointer ${
                          isSel
                            ? 'bg-[#17181C] text-white border-[#17181C]'
                            : isMaint
                              ? 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/25'
                              : 'bg-[#F7F8FA] text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-tabular text-xs font-bold">{eq.code}</span>
                          <span className="text-[11px] opacity-85">
                            {isMaint ? (locale === 'vi' ? 'BẢO TRÌ' : 'MAINT') : 'OK'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedEquipment && (
              <div className="p-4 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                    {selectedEquipment.code}
                  </span>
                  <StatusBadge status={selectedEquipment.technicalStatus} locale={locale} />
                </div>
                <p className="text-sm font-semibold text-[#17181C]">
                  {locale === 'vi' ? selectedEquipment.nameVi : selectedEquipment.nameEn}
                </p>
                {isInternalRole && (
                  <>
                    <p className="font-mono-tabular text-xs text-[#686D76]">
                      SN: {selectedEquipment.serialNumber}
                    </p>
                    {selectedEquipment.notes && (
                      <p className="text-xs text-[#686D76]">{selectedEquipment.notes}</p>
                    )}
                    {isManagerRole && (
                      <Link
                        to="/management/maintenance"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17181C] underline pt-1"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{locale === 'vi' ? 'Mở bảng Bảo trì & Tác động' : 'Open Maintenance Console'}</span>
                      </Link>
                    )}
                  </>
                )}
                {!isInternalRole && (
                  <p className="text-xs text-[#686D76]">
                    {selectedEquipment.technicalStatus === 'OPERATIONAL'
                      ? locale === 'vi'
                        ? 'Thiết bị đạt chuẩn an toàn và sẵn sàng phục vụ đặt chỗ.'
                        : 'Certified operational station available for booking.'
                      : locale === 'vi'
                        ? 'Thiết bị đang bảo trì định kỳ — không nhận đặt chỗ trên vị trí này.'
                        : 'Scheduled maintenance — temporarily excluded from bookings.'}
                  </p>
                )}
              </div>
            )}

            <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
              <p className="text-sm font-semibold text-[#17181C]">
                {locale === 'vi' ? 'Lịch lớp tại khu vực này' : 'Upcoming Sessions in Zone'}
              </p>
              {areaSessions.length === 0 ? (
                <p className="text-xs sm:text-sm text-[#686D76]">
                  {locale === 'vi'
                    ? 'Không gian tập tự do theo khung giờ mở cửa.'
                    : 'Open floor training available during center hours.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {areaSessions.map((ses) => {
                    const cap = computeEffectiveSessionCapacity(db, ses);
                    return (
                      <div
                        key={ses.id}
                        className="p-3 rounded-[10px] border border-[#E9EAEE] bg-white flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-[#17181C] truncate">
                            {locale === 'vi' ? ses.titleVi : ses.titleEn}
                          </p>
                          <p className="font-mono-tabular text-xs text-[#686D76]">
                            {formatDisplayDateTime(ses.startTime, locale)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                            {cap.confirmedBookings}/{cap.effectiveCapacity}
                          </span>
                          <div>
                            <Link
                              to={
                                isManagerRole
                                  ? `/management/sessions/${ses.id}`
                                  : currentAccount?.role === 'TRAINER'
                                    ? `/trainer/classes/${ses.id}`
                                    : currentAccount?.role === 'MEMBER'
                                      ? `/member/classes/${ses.id}`
                                      : `/login?next=${encodeURIComponent(`/member/classes/${ses.id}`)}`
                              }
                              className="text-xs font-semibold text-[#17181C] underline"
                            >
                              {isManagerRole
                                ? locale === 'vi'
                                  ? 'Quản lý'
                                  : 'Manage'
                                : currentAccount?.role === 'TRAINER'
                                  ? locale === 'vi'
                                    ? 'Điểm danh'
                                    : 'Roster'
                                  : locale === 'vi'
                                    ? 'Đặt chỗ'
                                    : 'Book'}
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </>
            )}
          </Surface>
        )}
      </div>
    </div>
  );
};
