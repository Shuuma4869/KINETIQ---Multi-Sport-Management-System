import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import {
  CardArtworkVersion,
  Locale,
  MembershipTier,
  MembershipTierCode,
  MembershipTierPolicyVersion,
} from '../../domains/shared/types';
import { soundEngine } from '../../shared/audio/soundEngine';
import { prefersReducedMotion } from '../../shared/motion/presets';
import { CARD_FINISH_SPECS, renderCardFaceDataUrl } from './cardMaterialsAndShaders';

export interface MembershipCoverflowProps {
  tiers: MembershipTier[];
  policies: MembershipTierPolicyVersion[];
  artworks: CardArtworkVersion[];
  selectedTierCode: MembershipTierCode;
  currentMemberTierCode?: MembershipTierCode | null;
  holderDisplayName: string;
  cardSerialByTier?: Partial<Record<MembershipTierCode, string>>;
  onSelectTier: (code: MembershipTierCode) => void;
  onOpenStudio: (code: MembershipTierCode) => void;
  locale: Locale;
}

export const MembershipCoverflow: React.FC<MembershipCoverflowProps> = ({
  tiers,
  policies,
  artworks,
  selectedTierCode,
  currentMemberTierCode,
  holderDisplayName,
  cardSerialByTier,
  onSelectTier,
  onOpenStudio,
  locale,
}) => {
  const ordered = [...tiers].sort((a, b) => a.rank - b.rank);
  const activeIndex = Math.max(
    0,
    ordered.findIndex((t) => t.code === selectedTierCode),
  );
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(960);
  const dragStartX = useRef<number | null>(null);
  const wheelLockRef = useRef<number>(0);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; mx: number; my: number; hovering: boolean }>({
    rx: 0,
    ry: 0,
    mx: 50,
    my: 40,
    hovering: false,
  });
  const reduced = prefersReducedMotion();

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    setStageWidth(el.clientWidth || 960);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) setStageWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isNarrowStage = stageWidth < 640;

  const stepBy = (delta: number) => {
    const nextIdx = Math.max(0, Math.min(ordered.length - 1, activeIndex + delta));
    if (nextIdx !== activeIndex) {
      soundEngine.play('membership.card.select');
      onSelectTier(ordered[nextIdx].code);
    }
  };

  return (
    <section
      data-coverflow="true"
      aria-label={locale === 'vi' ? 'Bộ sưu tập Thẻ hội viên KINETIQ' : 'KINETIQ Membership Card Collection'}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepBy(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepBy(1);
        }
      }}
      onPointerDown={(e) => {
        dragStartX.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (dragStartX.current === null) return;
        const dx = e.clientX - dragStartX.current;
        dragStartX.current = null;
        if (Math.abs(dx) > 44) {
          stepBy(dx < 0 ? 1 : -1);
        }
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaX) < 12 && Math.abs(e.deltaY) < 28) return;
        const now = e.timeStamp;
        if (now - wheelLockRef.current < 260) return;
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          e.preventDefault();
          wheelLockRef.current = now;
          stepBy(e.deltaX > 0 ? 1 : -1);
        }
      }}
      tabIndex={0}
      className="relative rounded-[24px] overflow-hidden bg-gradient-to-b from-[#13151B] via-[#1A1D25] to-[#101217] border border-[#2B2F3B] px-4 sm:px-8 py-8 sm:py-10 text-white select-none focus:outline-none focus:ring-2 focus:ring-[#FFD43B]"
    >
      {/* Subtle Architectural Radial Studio Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            selectedTierCode === 'APEX'
              ? 'radial-gradient(circle at 50% 42%, rgba(242,204,116,0.28), transparent 64%)'
              : selectedTierCode === 'ELITE'
                ? 'radial-gradient(circle at 50% 42%, rgba(216,180,101,0.22), transparent 64%)'
                : selectedTierCode === 'PRO'
                  ? 'radial-gradient(circle at 50% 42%, rgba(145,175,220,0.24), transparent 64%)'
                  : 'radial-gradient(circle at 50% 42%, rgba(226,232,240,0.20), transparent 64%)',
        }}
      />

      {/* Top Collection Header Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#E2BE75]">
            KINETIQ MEMBERSHIP COLLECTION
          </p>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white mt-0.5">
            {selectedTierCode === 'CORE' || selectedTierCode === 'PRO'
              ? locale === 'vi'
                ? 'Platinum Collection — Tinh chuẩn Bạch kim'
                : 'Platinum Collection — Precision Anodized Metal'
              : locale === 'vi'
                ? 'Black Gold Collection — Đỉnh cao Hắc kim'
                : 'Black Gold Collection — Obsidian & Sculpted Gold'}
          </h2>
        </div>

        {/* Tier Selector Pills */}
        <div className="flex items-center gap-1.5 bg-white/6 p-1 rounded-[12px] border border-white/10">
          {ordered.map((tier) => {
            const isSel = tier.code === selectedTierCode;
            const isMine = tier.code === currentMemberTierCode;
            return (
              <button
                key={tier.id}
                type="button"
                aria-pressed={isSel}
                onClick={() => {
                  soundEngine.play('membership.card.select');
                  onSelectTier(tier.code);
                }}
                className={`h-8 px-3 rounded-[8px] text-xs font-mono-tabular font-bold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                  isSel
                    ? tier.collection === 'BLACK_GOLD_COLLECTION'
                      ? 'bg-[#E2BE75] text-[#111216]'
                      : 'bg-white text-[#17181C]'
                    : 'text-[#C8CDD6] hover:bg-white/10'
                }`}
              >
                <span>{tier.code}</span>
                {isMine && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#15803D]">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    <span className="sr-only">
                      {locale === 'vi' ? '(Hạng hiện tại của bạn)' : '(Your current tier)'}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tier Standing Ribbon (positioned cleanly above card canvas — zero overlap on card face) */}
      <div className="relative z-20 h-7 flex items-center justify-center mb-1">
        {currentMemberTierCode === selectedTierCode ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#15803D] text-white shadow-md border border-white/20">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {locale === 'vi'
                ? `HẠNG HIỆN TẠI CỦA BẠN · ${selectedTierCode}`
                : `YOUR CURRENT TIER · ${selectedTierCode}`}
            </span>
          </span>
        ) : (
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.18em] text-[#9EA4B0]">
            {locale === 'vi'
              ? `ĐANG XEM MẪU THẺ HẠNG ${selectedTierCode}`
              : `PREVIEWING ${selectedTierCode} EDITION`}
          </span>
        )}
      </div>

      {/* 3D Perspective Coverflow Stage */}
      <div
        ref={stageRef}
        className="relative z-10 h-[270px] sm:h-[320px] flex items-center justify-center"
        style={{ perspective: '1350px' }}
      >
        {ordered.map((tier, idx) => {
          const offset = idx - activeIndex;
          const abs = Math.abs(offset);
          const isCenter = offset === 0;
          const art =
            artworks.find((a) => a.id === tier.activeArtworkVersionId) ??
            artworks.find((a) => a.tierCode === tier.code);
          const finish = art ? CARD_FINISH_SPECS[art.finishPreset] : CARD_FINISH_SPECS.SATIN_PLATINUM;
          const pol = policies.find((p) => p.tierCode === tier.code && p.isCurrent);
          const isDarkCard = tier.collection === 'BLACK_GOLD_COLLECTION';
          const isCurrentOwned = currentMemberTierCode === tier.code;

          const translateX = offset * (isNarrowStage ? 155 : 235);
          const translateZ = isCenter ? 55 : -abs * 110;
          const rotateY = isCenter ? 0 : -offset * 34;
          const scale = isCenter ? 1.02 : Math.max(0.72, 0.88 - (abs - 1) * 0.1);
          const opacity = abs > 2 ? 0.28 : isCenter ? 1 : 0.78;

          const serial =
            cardSerialByTier?.[tier.code] ??
            `KNTQ-${isDarkCard ? 'BG' : 'PL'}-${tier.code}-000${tier.rank}`;
          const renderedFaceUrl = art
            ? renderCardFaceDataUrl(tier.code, art, {
                holderName: holderDisplayName,
                memberCodeDisplay: `KNTQ-000${tier.rank}`,
                cardNumber: serial,
                issuedLabel: '01/2026',
                validUntilLabel: '12/2026',
                qrSeed: serial,
                isSpecimen: !isCurrentOwned,
              })
            : null;

          return (
            <div
              key={tier.id}
              data-coverflow-card={tier.code}
              data-active={isCenter ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              aria-label={`${tier.nameEn} — ${isCenter ? 'Open 360 Card Studio' : 'Select tier'}`}
              onClick={() => {
                if (isCenter) {
                  soundEngine.play('membership.card.inspect');
                  onOpenStudio(tier.code);
                } else {
                  soundEngine.play('membership.card.select');
                  onSelectTier(tier.code);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isCenter) onOpenStudio(tier.code);
                  else onSelectTier(tier.code);
                }
              }}
              onPointerMove={(e) => {
                if (!isCenter || reduced || e.pointerType === 'touch') return;
                const rect = e.currentTarget.getBoundingClientRect();
                const px = (e.clientX - rect.left) / Math.max(1, rect.width);
                const py = (e.clientY - rect.top) / Math.max(1, rect.height);
                setTilt({
                  rx: (0.5 - py) * 10,
                  ry: (px - 0.5) * 12,
                  mx: Math.round(px * 100),
                  my: Math.round(py * 100),
                  hovering: true,
                });
              }}
              onPointerLeave={() => {
                if (isCenter) setTilt({ rx: 0, ry: 0, mx: 50, my: 40, hovering: false });
              }}
              style={{
                transform: reduced
                  ? `translateX(${offset * 190}px) scale(${isCenter ? 1 : 0.84})`
                  : isCenter && tilt.hovering
                    ? `translate3d(${translateX}px, -4px, ${translateZ + 12}px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${scale})`
                    : `translate3d(${translateX}px, 0px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                zIndex: 30 - abs * 5,
                opacity,
                transition: reduced
                  ? 'opacity 120ms linear'
                  : isCenter && tilt.hovering
                    ? 'transform 90ms ease-out, opacity 360ms ease'
                    : 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1), opacity 360ms ease',
                background: renderedFaceUrl
                  ? `#0F1117 url(${renderedFaceUrl}) center/cover no-repeat`
                  : `linear-gradient(135deg, ${finish.baseTopHex} 0%, ${finish.baseBottomHex} 55%, ${finish.baseTopHex} 100%)`,
                color: finish.textPrimaryHex,
              }}
              className={`group overflow-hidden absolute left-1/2 top-1/2 -ml-[145px] -mt-[92px] sm:-ml-[188px] sm:-mt-[119px] w-[290px] sm:w-[376px] h-[184px] sm:h-[238px] rounded-[18px] p-5 sm:p-6 flex flex-col justify-between cursor-pointer shadow-[0_26px_60px_rgba(0,0,0,0.55)] border-2 ${
                isDarkCard
                  ? isCenter
                    ? 'border-[#E2BE75]'
                    : 'border-[#C6A15B]/45'
                  : isCenter
                    ? 'border-white'
                    : 'border-white/50'
              }`}
            >
              {/* Crisp Metallic Bevel Rim Highlight + Interactive Pointer Specular Sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[16px]"
                style={{
                  background: isCenter && tilt.hovering
                    ? `radial-gradient(circle at ${tilt.mx}% ${tilt.my}%, ${isDarkCard ? 'rgba(255,232,168,0.28)' : 'rgba(255,255,255,0.42)'}, transparent 52%), ${isDarkCard ? 'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 45%, rgba(226,190,117,0.16) 100%)' : 'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 45%, rgba(23,24,28,0.08) 100%)'}`
                    : isDarkCard
                      ? 'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 45%, rgba(226,190,117,0.14) 100%)'
                      : 'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 45%, rgba(23,24,28,0.08) 100%)',
                }}
              />
              {renderedFaceUrl ? null : (
                <>
              {/* Machined Top Header Fallback */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2 h-5 rounded-2xs"
                      style={{ backgroundColor: isDarkCard ? '#E2BE75' : '#17181C' }}
                    />
                    <span className="font-display font-black tracking-tight text-base sm:text-lg">
                      KINETIQ
                    </span>
                  </div>
                  <p
                    className="font-mono-tabular text-[9.5px] sm:text-[10.5px] uppercase tracking-widest mt-0.5"
                    style={{ color: finish.textSecondaryHex }}
                  >
                    {isDarkCard ? 'BLACK GOLD COLLECTION' : 'PLATINUM COLLECTION'}
                  </p>
                </div>

                <div className="text-right">
                  {isCurrentOwned && (
                    <span className="inline-block mb-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-[#15803D] text-white">
                      {locale === 'vi' ? 'HẠNG HIỆN TẠI' : 'CURRENT TIER'}
                    </span>
                  )}
                  <div className="flex items-center justify-end gap-1">
                    {tier.code === 'APEX' ? (
                      <Sparkles className="w-4 h-4 text-[#F1D79C]" />
                    ) : (
                      <Award className="w-4 h-4 opacity-80" />
                    )}
                    <span className="font-display font-black text-xl sm:text-2xl tracking-wide">
                      {tier.code}
                    </span>
                  </div>
                </div>
              </div>

              {/* Machined Contact Pad & Quick Policy Pill */}
              <div className="flex items-center justify-between gap-2 my-auto">
                <div
                  className="w-10 h-7 rounded-[6px] border grid grid-cols-2 gap-0.5 p-1"
                  style={{
                    borderColor: isDarkCard ? 'rgba(226,190,117,0.45)' : 'rgba(23,24,28,0.25)',
                    backgroundColor: isDarkCard ? 'rgba(226,190,117,0.16)' : 'rgba(255,255,255,0.45)',
                  }}
                >
                  <span className="rounded-2xs border border-current/20" />
                  <span className="rounded-2xs border border-current/20" />
                </div>
                {pol && (
                  <span
                    className="font-mono-tabular text-[10px] sm:text-[11px] font-semibold px-2.5 py-0.5 rounded-full border"
                    style={{
                      borderColor: isDarkCard ? 'rgba(226,190,117,0.35)' : 'rgba(23,24,28,0.18)',
                      color: finish.textSecondaryHex,
                    }}
                  >
                    {pol.bookingAdvanceDays}d Booking · {pol.addonDiscountPercent}% Priv · {pol.monthlyGuestPassAllowance} GP
                  </span>
                )}
              </div>

              {/* Bottom Personalization & Serial */}
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p
                    className="font-mono-tabular text-[10px] sm:text-[11px] truncate"
                    style={{ color: finish.textSecondaryHex }}
                  >
                    {serial}
                  </p>
                  <p className="font-display font-extrabold text-xs sm:text-sm tracking-wide uppercase truncate mt-0.5">
                    {holderDisplayName}
                  </p>
                </div>
                <span
                  className="font-mono-tabular text-[10px] font-bold uppercase underline shrink-0"
                  style={{ color: finish.textPrimaryHex }}
                >
                  {isCenter ? (locale === 'vi' ? 'Xem 3D 360° →' : 'Inspect 360° →') : ''}
                </span>
              </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Subtle Architectural Floor Reflection Pedestal */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative z-10 mx-auto -mt-3 h-7 w-[68%] max-w-[460px] rounded-full blur-xl opacity-45"
        style={{
          background:
            selectedTierCode === 'APEX' || selectedTierCode === 'ELITE'
              ? 'radial-gradient(ellipse, rgba(242,204,116,0.45), transparent 72%)'
              : selectedTierCode === 'PRO'
                ? 'radial-gradient(ellipse, rgba(145,175,220,0.42), transparent 72%)'
                : 'radial-gradient(ellipse, rgba(226,232,240,0.38), transparent 72%)',
        }}
      />

      {/* Bottom Coverflow Controls & CTA */}
      <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            disabled={activeIndex === 0}
            aria-label={locale === 'vi' ? 'Hạng thẻ trước' : 'Previous card tier'}
            className="h-10 w-10 rounded-[10px] border border-white/15 bg-white/8 hover:bg-white/15 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => stepBy(1)}
            disabled={activeIndex === ordered.length - 1}
            aria-label={locale === 'vi' ? 'Hạng thẻ tiếp theo' : 'Next card tier'}
            className="h-10 w-10 rounded-[10px] border border-white/15 bg-white/8 hover:bg-white/15 disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="hidden sm:inline text-xs text-[#A8ADB8] ml-1">
            {locale === 'vi'
              ? 'Kéo ngang, dùng phím ← → hoặc nhấn vào thẻ để chuyển hạng'
              : 'Swipe, use ← → keys, or click a card to switch tier'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.play('membership.card.inspect');
            onOpenStudio(selectedTierCode);
          }}
          className="h-10 px-5 rounded-[10px] bg-[#FFD43B] hover:bg-[#F5B700] text-[#17181C] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
        >
          {locale === 'vi'
            ? `Khám phá thẻ ${selectedTierCode} trong Studio 360°`
            : `Inspect ${selectedTierCode} in 360° Card Studio`}
        </button>
      </div>
    </section>
  );
};
