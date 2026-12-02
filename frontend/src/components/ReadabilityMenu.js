'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Contrast, Type } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { setHighContrast, setTextSize, useHighContrast, useTextSize } from '../lib/readability';

const TEXT = {
  en: {
    open: 'Text size and contrast',
    size: 'Text size',
    sizes: { md: 'Normal', lg: 'Large', xl: 'Larger' },
    contrast: 'High contrast',
    contrastHint: 'Darker text and clearer edges',
    on: 'On',
    off: 'Off',
  },
  si: {
    open: 'අකුරු ප්‍රමාණය සහ පැහැදිලිකම',
    size: 'අකුරු ප්‍රමාණය',
    sizes: { md: 'සාමාන්‍ය', lg: 'විශාල', xl: 'වඩා විශාල' },
    contrast: 'ඉහළ පැහැදිලිකම',
    contrastHint: 'තද අකුරු සහ පැහැදිලි දාර',
    on: 'ක්‍රියාත්මකයි',
    off: 'අක්‍රියයි',
  },
  ta: {
    open: 'எழுத்து அளவு மற்றும் வேறுபாடு',
    size: 'எழுத்து அளவு',
    sizes: { md: 'சாதாரண', lg: 'பெரிய', xl: 'மிகப் பெரிய' },
    contrast: 'உயர் வேறுபாடு',
    contrastHint: 'கருமையான எழுத்து, தெளிவான ஓரங்கள்',
    on: 'இயக்கம்',
    off: 'நிறுத்தம்',
  },
};

const SIZE_BUTTONS = [
  { value: 'md', mark: 'A', glyph: 'text-base' },
  { value: 'lg', mark: 'A+', glyph: 'text-xl' },
  { value: 'xl', mark: 'A++', glyph: 'text-2xl' },
];

// The A / A+ / A++ text-size switch and the high-contrast switch.
//   variant "button": a round "Aa" button that opens a small panel (headers)
//   variant "inline": the controls shown straight in place (phone menu)
export default function ReadabilityMenu({ variant = 'button', align = 'right', className = '', buttonClassName = '' }) {
  const { lang } = useLanguage();
  const s = TEXT[lang] || TEXT.en;
  const size = useTextSize();
  const contrast = useHighContrast();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const controls = (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-bold text-ink dark:text-white">{s.size}</p>
        <div role="radiogroup" aria-label={s.size} className="grid grid-cols-3 gap-2">
          {SIZE_BUTTONS.map(({ value, mark, glyph }) => {
            const selected = size === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${mark} ${s.sizes[value]}`}
                onClick={() => setTextSize(value)}
                className={`flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 px-1 py-1.5 transition-all ${
                  selected
                    ? 'border-magenta bg-magenta text-white shadow-md shadow-magenta/25'
                    : 'border-ink/15 bg-white text-ink hover:border-magenta/50 dark:border-white/15 dark:bg-slate-800 dark:text-white'
                }`}
              >
                <span className={`font-black leading-none ${glyph}`} style={{ fontSize: value === 'md' ? 16 : value === 'lg' ? 20 : 24 }}>
                  {mark}
                </span>
                <span className="mt-1 text-[11px] font-semibold leading-tight" style={{ fontSize: 11 }}>
                  {s.sizes[value]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={contrast}
        onClick={() => setHighContrast(!contrast)}
        className="flex w-full items-center gap-3 rounded-2xl border-2 border-ink/15 bg-white p-3 text-left transition hover:border-magenta/50 dark:border-white/15 dark:bg-slate-800"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-white dark:bg-white dark:text-slate-900">
          <Contrast className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink dark:text-white">{s.contrast}</span>
          <span className="block text-xs text-ink/60 dark:text-slate-400">{s.contrastHint}</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${contrast ? 'bg-emerald-600' : 'bg-ink/25 dark:bg-white/25'}`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${contrast ? 'left-7' : 'left-1'}`}
          />
        </span>
        <span className="sr-only">{contrast ? s.on : s.off}</span>
      </button>
    </div>
  );

  if (variant === 'inline') return <div className={className}>{controls}</div>;

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={s.open}
        title={s.open}
        className={`readability-trigger group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-slate-700 shadow-2xs transition-all duration-300 active:scale-90 sm:h-10 sm:w-10 dark:text-slate-200 dark:shadow-black/40 ${
          open || size !== 'md' || contrast
            ? 'border-magenta bg-magenta/10 text-magenta dark:border-magenta dark:bg-magenta/20 dark:text-pink-200'
            : 'border-ink/15 bg-white/90 hover:border-magenta hover:bg-magenta/5 hover:text-magenta dark:border-white/20 dark:bg-slate-800/90 dark:hover:border-white/40'
        } ${buttonClassName}`}
      >
        <Type className="h-4 w-4" />
        {(size !== 'md' || contrast) && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-magenta ring-2 ring-white dark:ring-slate-900" />
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={s.open}
          className={`readability-panel absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full z-[80] mt-2 w-[min(19rem,calc(100vw-1.5rem))] animate-fade-up rounded-3xl border border-ink/10 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-900`}
        >
          {controls}
        </div>
      )}
    </div>
  );
}
