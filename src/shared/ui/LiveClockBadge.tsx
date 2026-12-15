import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Locale } from '../../domains/shared/types';

export const LiveClockBadge: React.FC<{
  locale: Locale;
  compact?: boolean;
  dark?: boolean;
  className?: string;
}> = ({ locale, compact = false, dark = false, className = '' }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);

  const dateStr = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: compact ? undefined : 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);

  return (
    <div
      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] border text-xs ${
        dark
          ? 'bg-[#25272C] border-[#383B42] text-white'
          : 'bg-white border-[#E2E4E8] text-[#17181C]'
      } ${className}`}
      title={locale === 'vi' ? 'Đồng hồ thời gian thực (GMT+7)' : 'Live Real-Time Clock (ICT / GMT+7)'}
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
        ICT
      </span>
    </div>
  );
};
