import React, { Suspense, lazy, useState } from 'react';
import { Box, Calendar, MapPin, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { formatDisplayDateTime, parseMs } from '../../domains/shared/time';
import { EquipmentItem, TrainingArea } from '../../domains/shared/types';
import { useCurrentAccount, useKinetiqStore, useLocale } from '../../shared/api/clientStore';
import { Button, StatusBadge, Surface } from '../../shared/ui/Primitives';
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
  const [selectedAreaId, setSelectedAreaId] = useState<string>('area_pilates');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>('eq_ref_08');

  const selectedArea = db.areas.find((a) => a.id === selectedAreaId) ?? db.areas[0];
  const selectedEquipment = selectedEquipmentId
    ? db.equipment.find((e) => e.id === selectedEquipmentId) ?? null
    : null;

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
    <div className="space-y-5">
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
                className={`h-9 px-3.5 rounded-[10px] text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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

        <div className="flex items-center gap-2">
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
            {locale === 'vi' ? 'Lớp phủ mật độ' : 'Occupancy Overlay'}
          </Button>
        </div>
      </div>

      {/* Main Spatial Canvas + Live Resource Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          {viewMode === '3D' ? (
            <Suspense
              fallback={
                <div className="h-[460px] rounded-[16px] bg-[#17181C] border border-[#25272C] flex items-center justify-center text-xs text-[#9EA3AE]">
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
                onToggleHeatmap={() => setShowHeatmap((v) => !v)}
                onFallbackTo2D={() => setViewMode('2D')}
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
              locale={locale}
            />
          )}
        </div>

        {/* Synchronized Inspector Panel */}
        <Surface className="xl:col-span-4 p-5 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#686D76]">
                {selectedArea.code} · {selectedArea.areaSqm} m²
              </span>
              <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                {locale === 'vi' ? 'Sức chứa' : 'Cap'}: {selectedArea.capacity}
              </span>
            </div>
            <h3 className="font-display font-bold text-lg text-[#17181C] mt-1">
              {locale === 'vi' ? selectedArea.nameVi : selectedArea.nameEn}
            </h3>
            <p className="text-xs text-[#686D76] mt-1 leading-relaxed">
              {locale === 'vi' ? selectedArea.descriptionVi : selectedArea.descriptionEn}
            </p>
          </div>

          {/* Equipment Summary in Selected Zone */}
          {areaEquipments.length > 0 && (
            <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#17181C]">
                  {locale === 'vi' ? 'Thiết bị trong khu vực' : 'Zone Equipment'}
                </span>
                <span className="font-mono-tabular text-[#686D76]">
                  {operationalCount}/{areaEquipments.length}{' '}
                  {locale === 'vi' ? 'đạt chuẩn' : 'operational'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {areaEquipments.map((eq) => {
                  const isSel = eq.id === selectedEquipmentId;
                  const isMaint = eq.technicalStatus !== 'OPERATIONAL';
                  return (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => handleSelectEquipment(eq)}
                      className={`px-2.5 py-2 rounded-[8px] border text-left transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-[#17181C] text-white border-[#17181C]'
                          : isMaint
                            ? 'bg-[#FDECE9] text-[#B42318] border-[#B42318]/25'
                            : 'bg-[#F7F8FA] text-[#17181C] border-[#E2E4E8] hover:bg-[#F0F1F3]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono-tabular text-[11px] font-bold">{eq.code}</span>
                        <span className="text-[10px] opacity-85">
                          {isMaint ? 'MAINT' : 'OK'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Equipment Detail */}
          {selectedEquipment && (
            <div className="p-3.5 rounded-[10px] bg-[#F7F8FA] border border-[#E2E4E8] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-xs font-bold text-[#17181C]">
                  {selectedEquipment.code}
                </span>
                <StatusBadge status={selectedEquipment.technicalStatus} locale={locale} />
              </div>
              <p className="text-xs font-semibold text-[#17181C]">
                {locale === 'vi' ? selectedEquipment.nameVi : selectedEquipment.nameEn}
              </p>
              <p className="font-mono-tabular text-[11px] text-[#686D76]">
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

          {/* Live / Upcoming Sessions in This Zone */}
          <div className="pt-4 border-t border-[#E9EAEE] space-y-2.5">
            <p className="text-xs font-semibold text-[#17181C]">
              {locale === 'vi' ? 'Lịch lớp tại khu vực này' : 'Upcoming Sessions in Zone'}
            </p>
            {areaSessions.length === 0 ? (
              <p className="text-xs text-[#686D76]">
                {locale === 'vi' ? 'Không có lớp nhóm sắp tới (Open Access).' : 'No scheduled group sessions (Open Access zone).'}
              </p>
            ) : (
              <div className="space-y-2">
                {areaSessions.map((ses) => {
                  const cap = computeEffectiveSessionCapacity(db, ses);
                  return (
                    <div
                      key={ses.id}
                      className="p-2.5 rounded-[10px] border border-[#E9EAEE] bg-white flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#17181C] truncate">
                          {locale === 'vi' ? ses.titleVi : ses.titleEn}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[#686D76]">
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
                            className="text-[11px] font-semibold text-[#17181C] hover:underline inline-flex items-center gap-1"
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
      </div>
    </div>
  );
};
