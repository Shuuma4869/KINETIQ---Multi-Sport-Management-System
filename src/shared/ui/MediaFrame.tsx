import React, { useState } from 'react';
import { getAssetForKey } from '../assets/manifest';
import { Locale } from '../../domains/shared/types';

interface MediaFrameProps {
  assetKey: string;
  locale: Locale;
  className?: string;
  imgClassName?: string;
  altOverride?: string;
  priority?: boolean;
}

export const MediaFrame: React.FC<MediaFrameProps> = ({
  assetKey,
  locale,
  className = '',
  imgClassName = '',
  altOverride,
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);
  const asset = getAssetForKey(assetKey);
  const alt = altOverride ?? (locale === 'vi' ? asset.altVi : asset.altEn);

  return (
    <div
      className={`relative overflow-hidden bg-[#F0F1F3] ${className}`}
    >
      {!failed ? (
        <img
          src={asset.src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : 'auto'}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover ${imgClassName}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="w-full h-full flex flex-col justify-between p-6 bg-gradient-to-br from-[#F0F1F3] via-[#FFFFFF] to-[#FFF7D6]"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">
              KINETIQ // {asset.key.toUpperCase()}
            </span>
            <span className="w-3 h-3 bg-[#FFD43B] inline-block" />
          </div>
          <p className="text-sm font-medium text-[#17181C] max-w-xs">{alt}</p>
        </div>
      )}
    </div>
  );
};
