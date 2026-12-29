import React from 'react';

interface ScreenBannerProps {
  image: string;
  alt: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
}

/** Banner fotográfico padrão de cada tela (identidade Frota Prime). */
export function ScreenBanner({ image, alt, eyebrow, title, subtitle }: ScreenBannerProps) {
  return (
    <figure className="relative h-32 sm:h-44 overflow-hidden rounded-3xl border bdt-border shadow-lg no-print">
      <img
        src={image}
        alt={alt}
        className="absolute inset-0 h-full w-full object-cover"
        loading="lazy"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#071426]/88 via-[#071426]/40 to-transparent" />
      <figcaption className="absolute bottom-4 left-5 right-5 text-white">
        <span className="inline-flex items-center gap-2 rounded-full bg-cyan-400/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-cyan-100 ring-1 ring-cyan-300/40 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          {eyebrow}
        </span>
        <span className="mt-2 block text-lg sm:text-2xl font-bold tracking-tight">{title}</span>
        {subtitle && <span className="block text-xs sm:text-sm text-cyan-50/85">{subtitle}</span>}
      </figcaption>
    </figure>
  );
}
