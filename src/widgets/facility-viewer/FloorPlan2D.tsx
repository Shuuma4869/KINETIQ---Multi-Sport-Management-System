import React, { useMemo, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  computeSpatialAreaMetrics,
  SpatialOverlayMode,
} from '../../domains/reporting/spatialAnalytics';
import { EquipmentItem, Locale, TrainingArea } from '../../domains/shared/types';
import { useKinetiqStore } from '../../shared/api/clientStore';
import {
  buildCanonicalSpatialFacility,
  projectWorldToPlan2D,
} from './spatial/model/canonicalFacility';

interface FloorPlan2DProps {
  selectedAreaId: string | null;
  selectedEquipmentId: string | null;
  selectedRoomId?: string | null;
  onSelectArea: (area: TrainingArea) => void;
  onSelectEquipment: (eq: EquipmentItem) => void;
  onSelectRoom?: (roomId: string | null) => void;
  overlayMode: SpatialOverlayMode;
  locale: Locale;
}

function compactCadEquipmentCode(code: string): string {
  return code
    .replace(/^YOGA-ST-/i, 'Y-')
    .replace(/^PT-RIG-/i, 'PT-')
    .replace(/^DNC-AUD-/i, 'D-')
    .replace(/^GYM-RK-/i, 'R-')
    .replace(/^GYM-TM-/i, 'C-');
}

const SVG_W = 920;
const SVG_H = 660;
const SVG_PAD = 34;

export const FloorPlan2D: React.FC<FloorPlan2DProps> = ({
  selectedAreaId,
  selectedEquipmentId,
  selectedRoomId,
  onSelectArea,
  onSelectEquipment,
  onSelectRoom,
  overlayMode,
  locale,
}) => {
  const { db } = useKinetiqStore();
  const [zoom, setZoom] = useState(1);

  const canonical = useMemo(
    () => buildCanonicalSpatialFacility(db.areas, db.equipment),
    [db.areas, db.equipment],
  );

  const metricById = useMemo(() => {
    return new Map(db.areas.map((a) => [a.id, computeSpatialAreaMetrics(db, a, overlayMode)]));
  }, [db, overlayMode]);

  const areaById = new Map(db.areas.map((a) => [a.id, a]));
  const eqById = new Map(db.equipment.map((e) => [e.id, e]));

  const proj = (x: number, z: number) =>
    projectWorldToPlan2D(x, z, canonical.bounds, SVG_W, SVG_H, SVG_PAD);

  const sampleProj = proj(canonical.bounds.minX, canonical.bounds.minZ);
  const pxPerM = sampleProj.scalePxPerMeter;

  // Dynamic zoom viewBox centered cleanly around blueprint centroid
  const vbW = SVG_W / zoom;
  const vbH = SVG_H / zoom;
  const vbX = (SVG_W - vbW) / 2;
  const vbY = (SVG_H - vbH) / 2;

  const slabOrigin = proj(canonical.bounds.minX, canonical.bounds.minZ);

  return (
    <div
      data-spatial-mode="2d"
      className="relative rounded-[16px] border border-[#E2E4E8] bg-[#F7F8FA] overflow-hidden"
    >
      {/* Architectural HUD Strip */}
      <div className="px-4 py-2.5 border-b border-[#E2E4E8] bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-mono-tabular tracking-wider px-2 py-0.5 rounded bg-[#17181C] text-[#FFD43B] text-[10px] font-bold">
            {locale === 'vi' ? 'MẶT BẰNG 2D · 1.180 m²' : '2D BLUEPRINT · 1,180 m²'}
          </span>
          <span className="text-[#494D56]">
            {locale === 'vi'
              ? 'Mặt bằng đồng bộ hình học 1:1 với 3D Digital Twin'
              : 'Geometric 1:1 Parity with 3D Digital Twin'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
            aria-label={locale === 'vi' ? 'Thu nhỏ sơ đồ 2D' : 'Zoom out 2D plan'}
            className="h-7 w-7 rounded-md border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5 text-[#17181C]" />
          </button>
          <span className="font-mono-tabular text-[11px] font-semibold px-2 text-[#17181C]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            aria-label={locale === 'vi' ? 'Phóng to sơ đồ 2D' : 'Zoom in 2D plan'}
            className="h-7 w-7 rounded-md border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5 text-[#17181C]" />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label={locale === 'vi' ? 'Đặt lại tỷ lệ' : 'Reset zoom'}
              className="h-7 px-2 rounded-md border border-[#E2E4E8] bg-white hover:bg-[#F0F1F3] inline-flex items-center cursor-pointer text-[11px] text-[#494D56]"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Authoritative Canonical SVG Architectural Plan */}
      <div className="p-2 sm:p-4 bg-[#F4F5F8]">
        <svg
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          role="img"
          aria-label={locale === 'vi' ? 'Sơ đồ kiến trúc 2D KINETIQ' : 'KINETIQ 2D Architectural Blueprint'}
          className="w-full h-auto max-h-[520px] select-none"
        >
          <defs>
            <pattern id="kinetiq-cad-grid" width={pxPerM * 2} height={pxPerM * 2} patternUnits="userSpaceOnUse">
              <path
                d={`M ${pxPerM * 2} 0 L 0 0 0 ${pxPerM * 2}`}
                fill="none"
                stroke="#E2E5EC"
                strokeWidth="0.7"
              />
            </pattern>
            <pattern id="overcap-hatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#B42318" strokeWidth="1.5" strokeOpacity="0.22" />
            </pattern>
          </defs>

          {/* Architectural Slab Perimeter */}
          <rect
            x={slabOrigin.u}
            y={slabOrigin.v}
            width={canonical.bounds.width * pxPerM}
            height={canonical.bounds.depth * pxPerM}
            rx="10"
            fill="#FFFFFF"
            stroke="#CBD0DA"
            strokeWidth="1.5"
          />
          <rect
            x={slabOrigin.u}
            y={slabOrigin.v}
            width={canonical.bounds.width * pxPerM}
            height={canonical.bounds.depth * pxPerM}
            rx="10"
            fill="url(#kinetiq-cad-grid)"
          />

          {/* Clickable Architectural Amenity Rooms: Lounge Bar, Women/Men Lockers & Sauna Recovery */}
          {canonical.architecturalRooms.map((rm) => {
            const tl = proj(rm.minX, rm.minZ);
            const rw = rm.width * pxPerM;
            const rd = rm.depth * pxPerM;
            const isRoomSel = selectedRoomId === rm.id;
            return (
              <g
                key={rm.id}
                role="button"
                tabIndex={0}
                aria-label={locale === 'vi' ? rm.labelVi : rm.labelEn}
                onClick={() => onSelectRoom?.(rm.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRoom?.(rm.id);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <rect
                  x={tl.u}
                  y={tl.v}
                  width={rw}
                  height={rd}
                  rx="4"
                  fill={rm.baseColorHex}
                  fillOpacity={0.92}
                  stroke={isRoomSel ? '#F5B700' : '#B8B1A3'}
                  strokeWidth={isRoomSel ? 2.6 : 1}
                  strokeDasharray={isRoomSel ? undefined : '4 2'}
                />
              </g>
            );
          })}

          {/* 5 Canonical Training Zones */}
          {canonical.zones.map((zone) => {
            const area = areaById.get(zone.areaId);
            const metric = metricById.get(zone.areaId);
            if (!area) return null;
            const tl = proj(zone.minX, zone.minZ);
            const zw = zone.width * pxPerM;
            const zd = zone.depth * pxPerM;
            const isSel = selectedAreaId === zone.areaId;
            const clipId = `zone-clip-${zone.areaId}`;
            const isNarrow = zone.width < 5;

            const fillHex =
              overlayMode === 'STANDARD'
                ? zone.baseColorHex
                : metric?.colorHex || zone.baseColorHex;

            return (
              <g
                key={zone.areaId}
                role="button"
                tabIndex={0}
                aria-label={`${locale === 'vi' ? zone.nameVi : zone.nameEn} (${metric?.ratioPercent ?? 0}%)`}
                onClick={() => onSelectArea(area)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectArea(area);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <defs>
                  <clipPath id={clipId}>
                    <rect x={tl.u + 4} y={tl.v + 2} width={Math.max(20, zw - 54)} height={20} />
                  </clipPath>
                </defs>
                <rect
                  x={tl.u}
                  y={tl.v}
                  width={zw}
                  height={zd}
                  rx="4"
                  fill={fillHex}
                  fillOpacity={overlayMode === 'STANDARD' ? 0.92 : 0.78}
                  stroke={metric?.isOverCapacity ? '#B42318' : isSel ? '#F5B700' : '#9AA1AE'}
                  strokeWidth={isSel ? 3 : metric?.isOverCapacity ? 2.4 : 1.1}
                />
                {metric?.isOverCapacity && (
                  <rect x={tl.u} y={tl.v} width={zw} height={zd} rx="4" fill="url(#overcap-hatch)" />
                )}

                {/* Left-clipped title + right-anchored metric badge so labels NEVER overlap */}
                <g clipPath={`url(#${clipId})`}>
                  <text
                    x={tl.u + 8}
                    y={tl.v + 15}
                    fontSize="9.5"
                    fontWeight="700"
                    fill="#17181C"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {isNarrow ? zone.code : `${zone.code} · ${locale === 'vi' ? zone.nameVi : zone.nameEn}`}
                  </text>
                </g>
                {metric && (
                  <text
                    x={tl.u + zw - 8}
                    y={tl.v + 15}
                    textAnchor="end"
                    fontSize="8.8"
                    fontWeight="700"
                    fill={metric.isOverCapacity ? '#B42318' : '#494D56'}
                    fontFamily="ui-monospace, monospace"
                  >
                    {overlayMode !== 'STANDARD' && metric.hasData ? `${metric.ratioPercent}%` : `${area.areaSqm} m²`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Non-Bookable Architectural Fixtures (Reception, QR Turnstiles, Planters) */}
          {canonical.fixtures.map((fx) => {
            const p = proj(fx.x, fx.z);
            const fw = fx.width * pxPerM;
            const fd = fx.depth * pxPerM;
            const rotDeg = (-fx.rotY * 180) / Math.PI;
            return (
              <g key={fx.id} transform={`translate(${p.u}, ${p.v}) rotate(${rotDeg})`} pointerEvents="none">
                {fx.kind === 'PLANT_PLANTER' ? (
                  <g>
                    <circle r={Math.max(7, fw * 0.48)} fill="#D3E2D5" stroke="#537A5B" strokeWidth="1.2" />
                    <circle r={Math.max(4, fw * 0.25)} fill="#4B7454" />
                  </g>
                ) : fx.kind === 'QR_TURNSTILE' ? (
                  <g>
                    <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="2" fill="#25272C" />
                    <circle cx="0" cy={-fd * 0.28} r="2.2" fill="#FFD43B" />
                  </g>
                ) : fx.kind === 'PROTEIN_BAR' ? (
                  <g>
                    <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="3" fill="#25272C" stroke="#D6AE5E" strokeWidth="1" />
                    <text x="0" y="3" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#FFD43B" fontFamily="Inter, system-ui, sans-serif">
                      PROTEIN BAR
                    </text>
                  </g>
                ) : fx.kind === 'LOCKER_BANK' ? (
                  <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="2" fill="#D5B994" stroke="#8C6D46" strokeWidth="1" />
                ) : fx.kind === 'SAUNA_CABIN' ? (
                  <g>
                    <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="3" fill="#E3B386" stroke="#8E5423" strokeWidth="1.2" />
                    <text x="0" y="3" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#5E310D" fontFamily="Inter, system-ui, sans-serif">
                      {locale === 'vi' ? 'SAUNA GỖ' : 'CEDAR SAUNA'}
                    </text>
                  </g>
                ) : fx.kind === 'COLD_PLUNGE' ? (
                  <g>
                    <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="4" fill="#A5DFE6" stroke="#0E7490" strokeWidth="1.2" />
                    <text x="0" y="3" textAnchor="middle" fontSize="6.8" fontWeight="700" fill="#155E75" fontFamily="Inter, system-ui, sans-serif">
                      {locale === 'vi' ? 'HỒ LẠNH' : 'COLD'}
                    </text>
                  </g>
                ) : fx.kind === 'SHOWER_CUBICLE' ? (
                  <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="2" fill="#E2EBF2" stroke="#64748B" strokeWidth="0.9" strokeDasharray="3 2" />
                ) : fx.kind === 'CABLE_CROSSOVER' ? (
                  <g>
                    <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="2" fill="#25272C" fillOpacity="0.88" stroke="#F5B700" strokeWidth="0.9" />
                    <line x1={-fw * 0.42} y1="0" x2={fw * 0.42} y2="0" stroke="#FFD43B" strokeWidth="1.2" />
                  </g>
                ) : fx.kind === 'LOUNGE_SOFA' ? (
                  <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="4" fill="#EFEAE0" stroke="#8B8376" strokeWidth="1" />
                ) : fx.kind === 'STEEL_COLUMN' ? (
                  <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="1" fill="#17181C" />
                ) : fx.kind === 'GYM_LIGHTBOX' ? (
                  <rect x={-fw / 2} y={-fd / 2} width={fw} height={fd} rx="1" fill="#3B82F6" fillOpacity="0.55" stroke="#1D4ED8" strokeWidth="0.8" />
                ) : (
                  <rect
                    x={-fw / 2}
                    y={-fd / 2}
                    width={fw}
                    height={fd}
                    rx="3"
                    fill={fx.kind === 'RECEPTION_DESK' ? '#17181C' : '#D5D8E0'}
                    stroke="#686D76"
                    strokeWidth="0.9"
                    fillOpacity={fx.kind === 'LIGHT_COVE' ? 0.2 : 0.85}
                  />
                )}
                {fx.kind === 'RECEPTION_DESK' && (
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fill="#FFD43B"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {locale === 'vi' ? 'LỄ TÂN' : 'RECEPTION'}
                  </text>
                )}
              </g>
            );
          })}

          {/* Canonical Architectural Walls & Glazed Partitions */}
          {canonical.walls.map((w) => {
            const p1 = proj(w.x1, w.z1);
            const p2 = proj(w.x2, w.z2);
            const isGlass = w.kind === 'GLAZED_PARTITION';
            const isMirror = w.kind === 'MIRROR_WALL';
            return (
              <line
                key={w.id}
                x1={p1.u}
                y1={p1.v}
                x2={p2.u}
                y2={p2.v}
                stroke={isGlass ? '#4B749F' : isMirror ? '#0F766E' : '#17181C'}
                strokeWidth={isGlass ? 2.4 : isMirror ? 3.5 : 3.8}
                strokeDasharray={isGlass ? '6 3' : undefined}
                strokeLinecap="round"
                pointerEvents="none"
              />
            );
          })}

          {/* Doorway Threshold Plates */}
          {canonical.openings.map((op) => {
            const p1 = proj(op.x1, op.z1);
            const p2 = proj(op.x2, op.z2);
            return (
              <line
                key={op.id}
                x1={p1.u}
                y1={p1.v}
                x2={p2.u}
                y2={p2.v}
                stroke="#F5B700"
                strokeWidth="3.2"
                strokeLinecap="butt"
                pointerEvents="none"
              />
            );
          })}

          {/* Exact Projected Operational Equipment Silhouettes (28 Units) */}
          {canonical.equipment.map((eqNode) => {
            const eq = eqById.get(eqNode.equipmentId);
            if (!eq) return null;
            const p = proj(eqNode.x, eqNode.z);
            const wPx = Math.max(14, eqNode.width * pxPerM);
            const dPx = Math.max(14, eqNode.depth * pxPerM);
            const rotDeg = (-eqNode.rotY * 180) / Math.PI;
            const isSel = selectedEquipmentId === eqNode.equipmentId;
            const isMaint = !eqNode.operational;

            const strokeCol = isSel ? '#F5B700' : isMaint ? '#B42318' : '#17181C';
            const fillCol = isMaint
              ? '#FEE4E2'
              : eqNode.allocationStatus === 'RESERVED'
                ? '#FFF7D6'
                : '#FFFFFF';

            const isReserved = eqNode.allocationStatus === 'RESERVED';
            const statusTextVi = isMaint
              ? 'Đang bảo trì'
              : isReserved
                ? 'Đã đặt chỗ'
                : 'Sẵn sàng';
            const statusTextEn = isMaint
              ? 'Under Maintenance'
              : isReserved
                ? 'Reserved'
                : 'Available';

            return (
              <g
                key={eqNode.equipmentId}
                transform={`translate(${p.u}, ${p.v}) rotate(${rotDeg})`}
                role="button"
                tabIndex={0}
                aria-label={`${eq.code} — ${locale === 'vi' ? eq.nameVi : eq.nameEn} (${locale === 'vi' ? statusTextVi : statusTextEn})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEquipment(eq);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectEquipment(eq);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {/* Equipment CAD body */}
                <rect
                  x={-wPx / 2}
                  y={-dPx / 2}
                  width={wPx}
                  height={dPx}
                  rx="3"
                  fill={fillCol}
                  stroke={strokeCol}
                  strokeWidth={isSel ? 2.4 : 1.25}
                />

                {/* Distinct CAD internal linework per discipline */}
                {eqNode.equipmentType === 'PILATES_REFORMER' && (
                  <>
                    <rect
                      x={-wPx * 0.36}
                      y={-dPx * 0.24}
                      width={wPx * 0.72}
                      height={dPx * 0.42}
                      rx="1.5"
                      fill="#E5DEC9"
                      stroke="#686D76"
                      strokeWidth="0.7"
                    />
                    <line
                      x1={-wPx * 0.4}
                      y1={-dPx * 0.4}
                      x2={wPx * 0.4}
                      y2={-dPx * 0.4}
                      stroke="#17181C"
                      strokeWidth="1.5"
                    />
                  </>
                )}

                {(eqNode.equipmentType === 'POWER_RACK' ||
                  eqNode.equipmentType === 'SQUAT_RACK' ||
                  eqNode.equipmentType === 'PT_STATION' ||
                  eqNode.equipmentType === 'PT_CAGE') && (
                  <>
                    <line
                      x1={-wPx * 0.48}
                      y1="0"
                      x2={wPx * 0.48}
                      y2="0"
                      stroke="#494D56"
                      strokeWidth="1.6"
                    />
                    <circle cx={-wPx * 0.38} cy={-dPx * 0.34} r="2" fill="#17181C" />
                    <circle cx={wPx * 0.38} cy={-dPx * 0.34} r="2" fill="#17181C" />
                    <circle cx={-wPx * 0.38} cy={dPx * 0.34} r="2" fill="#17181C" />
                    <circle cx={wPx * 0.38} cy={dPx * 0.34} r="2" fill="#17181C" />
                  </>
                )}

                {eqNode.equipmentType === 'TREADMILL' && (
                  <rect
                    x={-wPx * 0.32}
                    y={-dPx * 0.25}
                    width={wPx * 0.64}
                    height={dPx * 0.62}
                    rx="1"
                    fill="#25272C"
                    fillOpacity="0.82"
                  />
                )}

                {/* Compact Collision-Free Equipment Code Badge with White Halo */}
                <text
                  x="0"
                  y={dPx / 2 + 8.5}
                  textAnchor="middle"
                  fontSize="7"
                  fontWeight="700"
                  fill={isMaint ? '#B42318' : '#17181C'}
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  paintOrder="stroke"
                  fontFamily="ui-monospace, monospace"
                >
                  {compactCadEquipmentCode(eqNode.code)}
                </text>

                {isMaint && (
                  <g>
                    <circle cx={wPx / 2 - 2} cy={-dPx / 2 + 2} r="5.5" fill="#B42318" stroke="#FFFFFF" strokeWidth="1" />
                    <text
                      x={wPx / 2 - 2}
                      y={-dPx / 2 + 4.5}
                      textAnchor="middle"
                      fontSize="7"
                      fontWeight="800"
                      fill="#FFFFFF"
                    >
                      !
                    </text>
                  </g>
                )}
                {!isMaint && isReserved && (
                  <g>
                    <rect
                      x={wPx / 2 - 7}
                      y={-dPx / 2 - 3}
                      width="10"
                      height="10"
                      rx="2"
                      fill="#17181C"
                      stroke="#FFD43B"
                      strokeWidth="0.9"
                    />
                    <text
                      x={wPx / 2 - 2}
                      y={-dPx / 2 + 4.5}
                      textAnchor="middle"
                      fontSize="6.5"
                      fontWeight="800"
                      fill="#FFD43B"
                    >
                      R
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Top-Layer Collision-Free Architectural Room Labels (Placed in Open Floor Clearances) */}
          {canonical.architecturalRooms.map((rm) => {
            const tl = proj(rm.minX, rm.minZ);
            const rw = rm.width * pxPerM;
            const rd = rm.depth * pxPerM;
            const isSauna = rm.id === 'room_sauna_recovery';
            const pillW = Math.min(rw - 12, 148);
            const pillX = tl.u + (rw - pillW) / 2;
            const pillY = isSauna ? tl.v + rd - 20 : tl.v + rd / 2 - 7;
            return (
              <g key={`lbl_${rm.id}`} pointerEvents="none">
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={15}
                  rx="7.5"
                  fill="#FFFFFF"
                  fillOpacity="0.92"
                  stroke="#D8D2C5"
                  strokeWidth="0.8"
                />
                <text
                  x={pillX + pillW / 2}
                  y={pillY + 10.5}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fill="#3F3A31"
                  fontFamily="Inter, system-ui, sans-serif"
                >
                  {locale === 'vi' ? rm.labelVi : rm.labelEn}
                </text>
              </g>
            );
          })}

          {/* Architectural Scale Bar & Compass */}
          <g transform={`translate(${slabOrigin.u + 12}, ${SVG_H - 18})`} pointerEvents="none">
            <line x1="0" y1="0" x2={pxPerM * 5} y2="0" stroke="#17181C" strokeWidth="2" />
            <line x1="0" y1="-4" x2="0" y2="4" stroke="#17181C" strokeWidth="1.5" />
            <line x1={pxPerM * 5} y1="-4" x2={pxPerM * 5} y2="4" stroke="#17181C" strokeWidth="1.5" />
            <text x={pxPerM * 5 + 8} y="3" fontSize="9.5" fontWeight="700" fill="#17181C" fontFamily="ui-monospace, monospace">
              {locale === 'vi' ? '5 m · HƯỚNG BẮC ↑' : '5 m · NORTH ↑'}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
