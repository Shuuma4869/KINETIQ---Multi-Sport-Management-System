import React from 'react';
import { motion } from 'motion/react';
import { Locale } from '../../domains/shared/types';
import { getAssetForKey } from '../assets/manifest';
import { REVEAL_VARIANTS, prefersReducedMotion } from '../motion/presets';

export interface HeroMetric {
  value: string;
  label: string;
}

export const CommercialPhotoHero: React.FC<{
  assetKey: string;
  locale: Locale;
  kicker: string;
  title: string;
  subtitle: string;
  cta?: React.ReactNode;
  metrics?: HeroMetric[];
  compact?: boolean;
}> = ({
  assetKey,
  locale,
  kicker,
  title,
  subtitle,
  cta,
  metrics,
  compact = false,
}) => {
  const entry = getAssetForKey(assetKey);
  const reduced = prefersReducedMotion();

  return (
    <section
      className={`relative overflow-hidden bg-[#17181C] text-white border-b border-[#25272C] ${
        compact ? 'min-h-[300px] lg:min-h-[340px]' : 'min-h-[360px] lg:min-h-[450px]'
      } flex items-center`}
    >
      <img
        src={entry.src}
        alt={locale === 'vi' ? entry.altVi : entry.altEn}
        loading="eager"
        decoding="async"
        onError={(e) => {
          e.currentTarget.style.display = 'none';
        }}
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#17181C]/92 via-[#17181C]/78 to-[#17181C]/35"
        aria-hidden="true"
      />
      <div
        className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#17181C]/70 to-transparent"
        aria-hidden="true"
      />

      <div className="relative z-10 kinetiq-container-editorial w-full py-12 lg:py-16">
        <motion.div
          initial={reduced ? false : 'hidden'}
          animate="visible"
          variants={REVEAL_VARIANTS}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-8"
        >
          <div className="max-w-2xl space-y-3.5">
            <div className="inline-flex items-center gap-2 font-mono-tabular text-xs uppercase tracking-[0.16em] text-[#FFD43B]">
              <span className="w-2 h-2 bg-[#FFD43B] inline-block" aria-hidden="true" />
              <span>{kicker}</span>
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.08] text-white">
              {title}
            </h1>
            <p className="text-sm sm:text-base lg:text-lg text-[#D5D8E0] leading-relaxed max-w-xl">
              {subtitle}
            </p>
            {metrics && metrics.length > 0 && (
              <div className="pt-4 grid grid-cols-3 gap-6 border-t border-white/15 max-w-lg">
                {metrics.map((m) => (
                  <div key={m.label}>
                    <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#FFD43B]">
                      {m.value}
                    </p>
                    <p className="text-xs text-[#C4C8D0] mt-0.5">{m.label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          {cta && <div className="flex flex-wrap items-center gap-3 shrink-0">{cta}</div>}
        </motion.div>
      </div>
    </section>
  );
};

export const EditorialSplitHero: React.FC<{
  assetKey: string;
  locale: Locale;
  kicker: string;
  title: string;
  subtitle: string;
  cta?: React.ReactNode;
  metrics?: HeroMetric[];
}> = ({ assetKey, locale, kicker, title, subtitle, cta, metrics }) => {
  const entry = getAssetForKey(assetKey);
  const reduced = prefersReducedMotion();

  return (
    <section className="bg-white border-b border-[#E2E4E8]">
      <div className="kinetiq-container-editorial py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <motion.div
          initial={reduced ? false : 'hidden'}
          animate="visible"
          variants={REVEAL_VARIANTS}
          className="lg:col-span-6 space-y-4"
        >
          <div className="inline-flex items-center gap-2 font-mono-tabular text-xs uppercase tracking-[0.16em] text-[#686D76]">
            <span className="w-2.5 h-2.5 bg-[#FFD43B] inline-block" aria-hidden="true" />
            <span>{kicker}</span>
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.08] text-[#17181C]">
            {title}
          </h1>
          <p className="text-sm sm:text-base lg:text-lg text-[#686D76] leading-relaxed max-w-xl">
            {subtitle}
          </p>
          {cta && <div className="flex flex-wrap items-center gap-3 pt-1">{cta}</div>}
          {metrics && metrics.length > 0 && (
            <div className="pt-4 grid grid-cols-3 gap-5 border-t border-[#E9EAEE] max-w-lg">
              {metrics.map((m) => (
                <div key={m.label}>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#17181C]">
                    {m.value}
                  </p>
                  <p className="text-xs text-[#686D76] mt-0.5">{m.label}</p>
                </div>
              ))}
            </div>
          )}
        </motion.div>
        <div className="lg:col-span-6 h-[260px] sm:h-[320px] lg:h-[360px] rounded-[18px] overflow-hidden border border-[#E2E4E8] bg-[#F7F8FA]">
          <img
            src={entry.src}
            alt={locale === 'vi' ? entry.altVi : entry.altEn}
            loading="eager"
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="w-full h-full object-cover object-center"
          />
        </div>
      </div>
    </section>
  );
};

export const MinimalPageHeader: React.FC<{
  kicker: string;
  title: string;
  subtitle: string;
  cta?: React.ReactNode;
}> = ({ kicker, title, subtitle, cta }) => (
  <section className="bg-white border-b border-[#E2E4E8]">
    <div className="kinetiq-container-editorial py-10 lg:py-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
      <div className="max-w-2xl space-y-2.5">
        <p className="font-mono-tabular text-xs uppercase tracking-widest text-[#686D76]">{kicker}</p>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-[-0.025em] text-[#17181C]">
          {title}
        </h1>
        <p className="text-sm sm:text-base text-[#686D76] leading-relaxed">{subtitle}</p>
      </div>
      {cta && <div className="shrink-0">{cta}</div>}
    </div>
  </section>
);
