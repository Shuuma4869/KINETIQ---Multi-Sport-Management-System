import React from 'react';

interface LogoProps {
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const KinetiqLogo: React.FC<LogoProps> = ({ inverted = false, size = 'md' }) => {
  const frameCls =
    size === 'sm'
      ? 'h-9 w-[124px]'
      : size === 'lg'
        ? 'h-14 w-[190px]'
        : 'h-11 w-[150px]';

  const lockup = (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden shrink-0 select-none ${frameCls}`}
    >
      <img
        src="/assets/aistudio/logo_bbff2cd9.png"
        alt="KINETIQ — Multi-Sport Fitness Management System"
        draggable={false}
        className={`w-[162%] max-w-none h-auto shrink-0 pointer-events-none ${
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
