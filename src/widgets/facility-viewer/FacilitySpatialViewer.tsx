import React, { Suspense, lazy, useState } from 'react';
import { Box, Calendar, MapPin, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { formatDisplayDateTime, parseMs } from '../../domains/shared/time';
import { EquipmentItem, TrainingArea } from '../../domains/shared/types';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { Button, Select, StatusBadge, Surface } from '../../shared/ui/Primitives';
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

  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [overlayMode, setOverlayMode] = useState<SpatialOverlayMode>('BOOKING_UTILIZATION');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string>('area_pilates');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>('eq_ref_08');

  const selectedArea = db.areas.find((a) => a.id === selectedAreaId) ?? db.areas[0];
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

  const handleSelectArea = (area: TrainingArea) => {
    setSelectedAreaId(area.id);
    setSelectedEquipmentId(null);
  };

  const handleSelectEquipment = (eq: EquipmentItem) => {
    setSelectedEquipmentId(eq.id);
    setSelectedAreaId(eq.areaId);
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F7F8FA] p-4 sm:p-6 overflow-y-auto space-y-5'
          : 'space-y-5'
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {db.areas.map((area) => {
            const active = area.id === selectedArea.id;
            return (
              <button
                key={area.id}
                type="button"
                onClick={() => handleSelectArea(area)}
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
          <div className="w-56">
            <Select
              aria-label={locale === 'vi' ? 'Chế độ lớp phủ không gian' : 'Spatial Overlay Mode'}
              value={overlayMode}
              onChange={(e) => setOverlayMode(e.target.value as SpatialOverlayMode)}
            >
              <option value="BOOKING_UTILIZATION">
                {locale === 'vi' ? 'Đặt chỗ lớp hôm nay (Booking)' : 'Booking Utilization'}
              </option>
              <option value="PHYSICAL_OCCUPANCY">
                {locale === 'vi' ? 'Hiện diện vật lý phân khu (Live)' : 'Physical Zone Occupancy'}
              </option>
              <option value="EQUIPMENT_AVAILABILITY">
                {locale === 'vi' ? 'Sẵn sàng thiết bị' : 'Equipment Availability'}
              </option>
              <option value="MAINTENANCE_IMPACT">
                {locale === 'vi' ? 'Tác động bảo trì' : 'Maintenance Impact'}
              </option>
            </Select>
          </div>

          <div className="inline-flex p-1 bg-[#F0F1F3] rounded-[10px]">
            <button
              type="button"
              onClick={() => setViewMode('3D')}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === '3D' ? 'bg-white text-[#17181C] shadow-xs' : 'text-[#686D76]'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Spatial</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2D')}
              className={`h-8 px-3 rounded-[7px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === '2D' ? 'bg-white text-[#17181C] shadow-xs' : 'text-[#686D76]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>2D Plan</span>
            </button>
          </div>

          <Button
            size="sm"
            variant={showHeatmap ? 'solar' : 'outline'}
            onClick={() => setShowHeatmap((v) => !v)}
          >
            {locale === 'vi' ? 'Bật lớp phủ' : 'Overlay'}
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setInspectorCollapsed((v) => !v)}
            aria-label={inspectorCollapsed ? 'Show inspector' : 'Hide inspector'}
          >
            {inspectorCollapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen spatial viewer'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {/* Main Spatial Canvas + Synchronized Resource Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={inspectorCollapsed ? 'xl:col-span-12' : 'xl:col-span-8 2xl:col-span-9'}>
          {viewMode === '3D' ? (
            <Suspense
              fallback={
                <div className="h-[520px] rounded-[16px] bg-[#17181C] border border-[#25272C] flex items-center justify-center text-sm text-[#9EA3AE]">
                  {locale === 'vi' ? 'Đang tải không gian 3D Three.js...' : 'Loading Three.js 3D viewer...'}
                </div>
              }
            >
              <ThreeFacilityScene
                selectedAreaId={selectedArea.id}
                selectedEquipmentId={selectedEquipmentId}
                onSelectArea={handleSelectArea}
                onSelectEquipment={handleSelectEquipment}
                showHeatmap={showHeatmap}
                overlayMode={overlayMode}
                onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                onFallbackTo2D={() => setViewMode('2D')}
                isFullscreen={isFullscreen}
                onToggleFullscreen={() => setIsFullscreen((v) => !v)}
                locale={locale}
              />
            </Suspense>
          ) : (
            <FloorPlan2D
              selectedAreaId={selectedArea.id}
              selectedEquipmentId={selectedEquipmentId}
              onSelectArea={handleSelectArea}
              onSelectEquipment={handleSelectEquipment}
              showHeatmap={showHeatmap}
              overlayMode={overlayMode}
              locale={locale}
            />
          )}
        </div>

        {/* Synchronized Inspector Panel */}
        {!inspectorCollapsed && (
          <Surface className="xl:col-span-4 2xl:col-span-3 p-5 sm:p-6 space-y-5">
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

              {/* Authoritative Metric Readout (AUD-32: numerator/denominator + timestamp) */}
              <div className="mt-3 p-3.5 rounded-[12px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#17181C]">
                    {locale === 'vi' ? selectedMetric.statusLabelVi : selectedMetric.statusLabelEn}
                  </span>
                  {selectedMetric.hasData && (
                    <span className="font-mono-tabular font-bold text-[#17181C]">
                      {selectedMetric.ratioPercent}%
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#686D76]">
                  {locale === 'vi' ? selectedMetric.detailVi : selectedMetric.detailEn}
                </p>
                <p className="font-mono-tabular text-[11px] text-[#858A93]">
                  {locale === 'vi' ? 'Tính tại:' : 'As of:'}{' '}
                  {formatDisplayDateTime(selectedMetric.calculatedAtIso, locale)}
                </p>
              </div>
            </div>

            {areaEquipments.length > 0 && (
              <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-[#17181C]">
                    {locale === 'vi' ? 'Thiết bị trong khu vực' : 'Zone Equipment'}
                  </span>
                  <span className="font-mono-tabular text-[#686D76]">
                    {operationalCount}/{areaEquipments.length}{' '}
                    {locale === 'vi' ? 'đạt chuẩn' : 'operational'}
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
                          <span className="text-[11px] opacity-85">{isMaint ? 'MAINT' : 'OK'}</span>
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
                <p className="font-mono-tabular text-xs text-[#686D76]">
                  SN: {selectedEquipment.serialNumber}
                </p>
                {selectedEquipment.notes && (
                  <p className="text-xs text-[#686D76]">{selectedEquipment.notes}</p>
                )}
                {(managementMode || currentAccount?.role === 'MANAGER' || currentAccount?.role === 'SYSTEM_ADMIN') && (
                  <Link
                    to="/management/maintenance"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17181C] underline pt-1"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>{locale === 'vi' ? 'Mở bảng Bảo trì & Tác động' : 'Open Maintenance Console'}</span>
                  </Link>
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
                    ? 'Không có lớp nhóm sắp tới (Open Access).'
                    : 'No scheduled group sessions (Open Access zone).'}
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
                                managementMode
                                  ? `/management/sessions/${ses.id}`
                                  : currentAccount?.role === 'MEMBER'
                                    ? `/member/classes/${ses.id}`
                                    : '/timetable'
                              }
                              className="text-xs font-semibold text-[#17181C] hover:underline inline-flex items-center gap-1"
                            >
                              <Calendar className="w-3 h-3" />
                              <span>{locale === 'vi' ? 'Chi tiết' : 'Inspect'}</span>
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Surface>
        )}
      </div>
    </div>
  );
};
