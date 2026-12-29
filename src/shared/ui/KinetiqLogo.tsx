import React from 'react';

interface LogoProps {
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const KinetiqLogo: React.FC<LogoProps> = ({ inverted = false, size = 'md' }) => {
  const frameCls =
    size === 'sm'
      ? 'h-7 w-[96px] sm:h-8 sm:w-[112px]'
      : size === 'lg'
        ? 'h-12 w-[170px]'
        : 'h-10 w-[140px]';

  const lockup = (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 select-none ${frameCls}`}
    >
      <img
        src="/assets/aistudio/logo_kinetiq.webp"
        alt="KINETIQ — Multi-Sport Fitness Management System"
        width={140}
        height={40}
        decoding="async"
        draggable={false}
        className={`w-full h-full object-cover object-center scale-[1.58] pointer-events-none ${
          inverted ? '' : 'mix-blend-multiply'
        }`}
      />
    </span>
  );

  if (inverted) {
    return (
      <span className="inline-flex items-center justify-center bg-white rounded-[10px] px-2.5 py-1 shadow-xs border border-white/15 shrink-0">
        {lockup}
      </span>
    );
  }

  return lockup;
};
