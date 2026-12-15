import React from 'react';

interface TrainerAvatarProps {
  fullName: string;
  avatarCode: string;
  accentHex?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const TrainerAvatar: React.FC<TrainerAvatarProps> = ({
  fullName,
  avatarCode,
  accentHex = '#FFD43B',
  size = 'md',
}) => {
  const parts = fullName.trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : fullName.slice(0, 2).toUpperCase();

  const dimCls =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-16 h-16 text-lg'
        : 'w-11 h-11 text-sm';

  return (
    <div
      className={`relative shrink-0 rounded-[10px] bg-[#17181C] text-white font-display font-bold flex items-center justify-center border border-[#25272C] ${dimCls}`}
      aria-label={`${fullName} (${avatarCode})`}
    >
      <span>{initials}</span>
      <span
        className="absolute bottom-0 left-0 right-0 h-[3px] rounded-b-[9px]"
        style={{ backgroundColor: accentHex }}
        aria-hidden="true"
      />
    </div>
  );
};
