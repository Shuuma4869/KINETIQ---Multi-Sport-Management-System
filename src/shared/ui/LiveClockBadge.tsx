import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { parseMs } from '../../domains/shared/time';
import { Locale } from '../../domains/shared/types';
import { useKinetiqStore } from '../api/clientStore';

export const LiveClockBadge: React.FC<{
  locale: Locale;
  compact?: boolean;
  dark?: boolean;
  className?: string;
}> = ({ locale, compact = false, dark = false, className = '' }) => {
  const demoClockIso = useKinetiqStore((s) => s.db.demoClockIso);
  const [tick, setTick] = useState<{ anchor: string; elapsed: number }>(() => ({
    anchor: demoClockIso,
    elapsed: 0,
  }));

  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((prev) =>
        prev.anchor === demoClockIso
          ? { anchor: demoClockIso, elapsed: prev.elapsed + 1 }
          : { anchor: demoClockIso, elapsed: 1 },
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [demoClockIso]);

  const elapsedSec = tick.anchor === demoClockIso ? tick.elapsed : 0;
  const parsedBase = parseMs(demoClockIso);
  const baseMs = Number.isFinite(parsedBase) ? parsedBase : 1797300000000;
  const displayDate = new Date(baseMs + elapsedSec * 1000);

  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(displayDate);

  const dateStr = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: compact ? undefined : 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(displayDate);

  return (
    <div
      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] border text-xs ${
        dark
          ? 'bg-[#25272C] border-[#383B42] text-white'
          : 'bg-white border-[#E2E4E8] text-[#17181C]'
      } ${className}`}
      title={locale === 'vi' ? 'Giờ vận hành trung tâm (GMT+7)' : 'Studio Operational Clock (ICT / GMT+7)'}
    >
      <Clock className={`w-3.5 h-3.5 shrink-0 ${dark ? 'text-[#FFD43B]' : 'text-[#17181C]'}`} />
      <span className="font-mono-tabular font-semibold tracking-tight">{timeStr}</span>
      {!compact && (
        <>
          <span className={dark ? 'text-[#858A93]' : 'text-[#A0A5AE]'}>·</span>
          <span className={`font-mono-tabular text-[11px] ${dark ? 'text-[#D0D3D8]' : 'text-[#686D76]'}`}>
            {dateStr}
          </span>
        </>
      )}
      <span
        className={`font-mono-tabular text-[10px] px-1.5 py-0.5 rounded-[4px] ${
          dark ? 'bg-[#17181C] text-[#FFD43B]' : 'bg-[#F0F1F3] text-[#494D56]'
        }`}
      >
        GMT+7
      </span>
    </div>
  );
};
