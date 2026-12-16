import React, { useState } from 'react';
import { computeEffectiveSessionCapacity } from '../../domains/scheduling/conflicts';
import { computeSpatialAreaMetrics, SpatialOverlayMode } from '../../domains/reporting/spatialAnalytics';
import { formatDisplayTime, parseMs } from '../../domains/shared/time';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';

interface FloorPlan2DProps {
  selectedAreaId: string | null;
  selectedEquipmentId: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  showHeatmap: boolean;
  overlayMode: SpatialOverlayMode;
  locale: Locale;
}

export const FloorPlan2D: React.FC<FloorPlan2DProps> = ({
  selectedAreaId,
  selectedEquipmentId,
  onSelectArea,
  onSelectEquipment,
  showHeatmap,
  overlayMode,
  locale,
}) => {
  const { db } = useKinetiqStore();
  const [zoomPct, setZoomPct] = useState<100 | 125 | 150>(100);
  const nowMs = parseMs(db.demoClockIso);

  const areaStats = (area: TrainingArea) => {
    const activeSession = db.sessions.find(
      (s) =>
        s.areaId === area.id &&
        s.status === 'PUBLISHED' &&
        parseMs(s.startTime) <= nowMs &&
        nowMs <= parseMs(s.endTime),
    );
    const nextSession = db.sessions
      .filter((s) => s.areaId === area.id && s.status === 'PUBLISHED' && parseMs(s.startTime) > nowMs)
      .sort((a, b) => parseMs(a.startTime) - parseMs(b.startTime))[0];

    const sessionRef = activeSession ?? nextSession;
    const cap = sessionRef ? computeEffectiveSessionCapacity(db, sessionRef) : null;
    const spatialMetric = computeSpatialAreaMetrics(db, area, overlayMode);

    return { activeSession, nextSession, cap, spatialMetric };
  };

  return (
    <div className="w-full bg-white border border-[#E2E4E8] rounded-[16px] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
            {locale === 'vi' ? 'MẶT BẰNG KIẾN TRÚC 2D · ~850 m²' : '2D ARCHITECTURAL FLOORPLAN · ~850 m²'}
          </p>
          <p className="text-xs sm:text-sm text-[#686D76]">
            {locale === 'vi'
              ? 'Nhấp vào phân khu hoặc từng máy tập (REF-01..08) để kiểm tra tình trạng kỹ thuật và đặt chỗ.'
              : 'Select any training zone or station (REF-01..08) to inspect technical readiness and capacity.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#686D76]">
          <div className="inline-flex items-center border border-[#E2E4E8] rounded-[8px] p-0.5 bg-[#F7F8FA]">
            {([100, 125, 150] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setZoomPct(pct)}
                className={`px-2 py-1 rounded-[6px] font-mono-tabular text-[11px] font-semibold cursor-pointer ${
                  zoomPct === pct ? 'bg-[#17181C] text-white' : 'text-[#686D76] hover:text-[#17181C]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D]" />
            {locale === 'vi' ? 'Vận hành tốt' : 'Operational'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F5B700]" />
            {locale === 'vi' ? 'Đang có lớp / Đang giữ' : 'Reserved / Active'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#B42318]" />
            {locale === 'vi' ? 'Bảo trì / Ngưng máy' : 'Maintenance'}
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 1000 560"
          style={{ width: `${zoomPct}%`, minWidth: zoomPct === 100 ? '600px' : `${zoomPct * 6}px` }}
          className="h-auto select-none bg-[#F7F8FA] rounded-[12px] border border-[#E2E4E8] transition-all duration-200"
          role="img"
          aria-label={locale === 'vi' ? 'Sơ đồ 5 phân khu KINETIQ' : 'KINETIQ 5-Zone Floorplan'}
        >
          {/* Subtle architectural grid */}
          <defs>
            <pattern id="kinetiq-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E4E8" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="1000" height="560" fill="url(#kinetiq-grid)" />

          {/* Reception & Entry spine */}
          <rect x="30" y="20" width="940" height="44" rx="8" fill="#17181C" />
          <text x="52" y="47" fill="#FFD43B" fontSize="13" fontWeight="700" fontFamily="monospace">
            RECEPTION &amp; QR ENTRY SPINE · KINETIQ SOLAR VELOCITY
          </text>
          <text x="950" y="47" fill="#C4C8D0" fontSize="11" textAnchor="end" fontFamily="monospace">
            {db.visits.filter((v) => v.status === 'IN_FACILITY').length}{' '}
            {locale === 'vi' ? 'ĐANG HIỆN DIỆN' : 'IN FACILITY'}
          </text>

          {/* 5 Training Zones */}
          {db.areas.map((area) => {
            const { x, y, w, h } = area.floorBounds;
            const isSelected = selectedAreaId === area.id;
            const stats = areaStats(area);
            const areaEq = db.equipment.filter((e) => e.areaId === area.id);
            const maintCount = areaEq.filter((e) => e.technicalStatus !== 'OPERATIONAL').length;

            let fill = '#FFFFFF';
            if (showHeatmap) {
              fill = stats.spatialMetric.colorHex;
            }
            if (isSelected) {
              fill = '#FFFDF5';
            }

            return (
              <g
                key={area.id}
                onClick={() => onSelectArea(area)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={locale === 'vi' ? area.nameVi : area.nameEn}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectArea(area);
                  }
                }}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={12}
                  fill={fill}
                  stroke={isSelected ? '#17181C' : '#D2D5DC'}
                  strokeWidth={isSelected ? 2.8 : 1.5}
                />
                {/* Solar accent bar */}
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={6}
                  rx={3}
                  fill={isSelected ? '#FFD43B' : maintCount > 0 ? '#F5B700' : '#E2E4E8'}
                />

                <text x={x + 14} y={y + 30} fill="#17181C" fontSize="12.5" fontWeight="700">
                  {(() => {
                    const name = locale === 'vi' ? area.nameVi : area.nameEn;
                    const maxNameChars = Math.max(14, Math.floor((w - 110) / 7));
                    return name.length > maxNameChars ? `${name.slice(0, maxNameChars - 1)}…` : name;
                  })()}
                </text>
                <text x={x + 14} y={y + 48} fill="#686D76" fontSize="10.5" fontFamily="monospace">
                  {area.code} · {area.areaSqm} m² ·{' '}
                  {stats.spatialMetric.hasData
                    ? `${stats.spatialMetric.numerator}/${stats.spatialMetric.denominator}`
                    : locale === 'vi'
                      ? '0 dữ liệu'
                      : '0'}
                </text>

                {/* Live overlay metric pill */}
                <g>
                  <rect x={x + w - 82} y={y + 14} width={68} height={22} rx={6} fill="#17181C" />
                  <text
                    x={x + w - 48}
                    y={y + 29}
                    fill="#FFD43B"
                    fontSize="10.5"
                    fontWeight="700"
                    textAnchor="middle"
                    fontFamily="monospace"
                  >
                    {stats.spatialMetric.hasData
                      ? `${stats.spatialMetric.numerator}/${stats.spatialMetric.denominator}`
                      : 'N/A'}
                  </text>
                </g>

                {(stats.activeSession || stats.nextSession) && (() => {
                  const rawSessionLabel = stats.activeSession
                    ? `${locale === 'vi' ? 'Đang diễn ra' : 'Live'}: ${
                        locale === 'vi' ? stats.activeSession.titleVi : stats.activeSession.titleEn
                      }`
                    : `${locale === 'vi' ? 'Sắp tới' : 'Next'} ${formatDisplayTime(
                        stats.nextSession!.startTime,
                      )}: ${
                        locale === 'vi' ? stats.nextSession!.titleVi : stats.nextSession!.titleEn
                      }`;
                  const maxChars = Math.max(18, Math.floor((w - 32) / 6.2));
                  const label =
                    rawSessionLabel.length > maxChars
                      ? `${rawSessionLabel.slice(0, maxChars - 1)}…`
                      : rawSessionLabel;
                  return (
                    <text x={x + 16} y={y + h - 14} fill="#686D76" fontSize="10.5">
                      {label}
                    </text>
                  );
                })()}

                {/* Render Equipment Stations inside Zone */}
                {areaEq.map((eq, idx) => {
                  const cols =
                    area.id === 'area_gym'
                      ? 5
                      : area.id === 'area_pilates'
                        ? 4
                        : 2;
                  const col = idx % cols;
                  const row = Math.floor(idx / cols);
                  const padX = 16;
                  const gapX = 10;
                  const usableW = w - padX * 2;
                  const cellW = (usableW - gapX * (cols - 1)) / cols;
                  const eqW = Math.min(120, cellW);
                  const eqX = x + padX + col * (cellW + gapX);
                  const eqY = y + 66 + row * 46;
                  const eqSelected = selectedEquipmentId === eq.id;

                  const isMaint = eq.technicalStatus !== 'OPERATIONAL';
                  const isInUse =
                    !isMaint &&
                    Boolean(
                      stats.activeSession?.allocatedEquipmentIds.includes(eq.id) ||
                        eq.allocationStatus === 'RESERVED' ||
                        eq.allocationStatus === 'IN_USE',
                    );

                  const eqFill = isMaint ? '#FDECE9' : isInUse ? '#FFF4D5' : '#E8F5EB';
                  const eqStroke = eqSelected
                    ? '#17181C'
                    : isMaint
                      ? '#B42318'
                      : isInUse
                        ? '#A16207'
                        : '#15803D';

                  return (
                    <g
                      key={eq.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEquipment(eq);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={eqX}
                        y={eqY}
                        width={eqW}
                        height={34}
                        rx={6}
                        fill={eqFill}
                        stroke={eqStroke}
                        strokeWidth={eqSelected ? 2.4 : 1.2}
                      />
                      <text
                        x={eqX + eqW / 2}
                        y={eqY + 15}
                        fill="#17181C"
                        fontSize="10"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {eq.code}
                      </text>
                      <text
                        x={eqX + eqW / 2}
                        y={eqY + 27}
                        fill={isMaint ? '#B42318' : isInUse ? '#A16207' : '#15803D'}
                        fontSize="8.5"
                        fontWeight="600"
                        textAnchor="middle"
                      >
                        {isMaint
                          ? locale === 'vi'
                            ? 'BẢO TRÌ'
                            : 'MAINT'
                          : isInUse
                            ? locale === 'vi'
                              ? 'ĐÃ ĐẶT'
                              : 'BOOKED'
                            : locale === 'vi'
                              ? 'SẴN SÀNG'
                              : 'READY'}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
