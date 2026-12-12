import type {
  BorderLineStyle,
  ObjectShadowPreset,
  SurfaceDecorationProps,
} from '@openboard/shared';
import React from 'react';

interface SurfaceEffectsSectionProps {
  values: SurfaceDecorationProps;
  accentColor?: string;
  maxRadius?: number;
  testIdPrefix: 'text' | 'image';
  onChange: (patch: Partial<SurfaceDecorationProps>) => void;
}

const BORDER_SWATCHES = [
  { label: 'None', value: 'none' },
  { label: 'White', value: '#ffffff' },
  { label: 'Slate', value: '#0f172a' },
  { label: 'Indigo', value: '#4f46e5' },
  { label: 'Cyan', value: '#06b6d4' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Pink', value: '#ec4899' },
] as const;

const SHADOW_PRESETS: { id: ObjectShadowPreset; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'soft', label: 'Soft' },
  { id: 'lifted', label: 'Lifted' },
  { id: 'hard', label: 'Hard' },
  { id: 'glow', label: 'Glow' },
];

const SHADOW_SWATCHES = [
  '#0f172a',
  '#4f46e5',
  '#06b6d4',
  '#ec4899',
  '#10b981',
  '#f59e0b',
] as const;

const BORDER_STYLES: { id: BorderLineStyle; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
];

export const SurfaceEffectsSection: React.FC<SurfaceEffectsSectionProps> = ({
  values,
  accentColor = '#4f46e5',
  maxRadius = 100,
  testIdPrefix,
  onChange,
}) => {
  const borderWidth = values.borderWidth ?? 0;
  const borderColor = values.borderColor || '#4f46e5';
  const borderStyle: BorderLineStyle = values.borderStyle ?? 'solid';
  const cornerRadius = values.cornerRadius ?? 8;
  const shadowPreset: ObjectShadowPreset = values.shadowPreset ?? 'none';
  const shadowColor =
    values.shadowColor ||
    (shadowPreset === 'glow' ? borderColor || accentColor : '#0f172a');
  const shadowBlur =
    values.shadowBlur ??
    (shadowPreset === 'lifted'
      ? 28
      : shadowPreset === 'glow'
        ? 24
        : shadowPreset === 'hard'
          ? 0
          : 16);
  const shadowOpacity =
    values.shadowOpacity ??
    (shadowPreset === 'hard'
      ? 0.85
      : shadowPreset === 'glow'
        ? 0.65
        : shadowPreset === 'lifted'
          ? 0.26
          : 0.18);

  const clampedMaxRadius = Math.max(16, Math.min(140, Math.round(maxRadius)));

  return (
    <div className="space-y-3 border-t border-slate-200/80 pt-2.5 dark:border-slate-700/70">
      {/* 1. Stroke / Border */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            Border / Stroke
          </span>
          <span className="font-mono-num text-slate-500">
            {borderWidth > 0 ? `${borderWidth} px` : 'Off'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {BORDER_SWATCHES.map((sw) => {
            const isActive =
              sw.value === 'none'
                ? borderWidth === 0
                : borderWidth > 0 &&
                  borderColor.toLowerCase() === sw.value.toLowerCase();
            return (
              <button
                key={sw.label}
                type="button"
                title={sw.label}
                aria-label={`${testIdPrefix} border ${sw.label}`}
                data-testid={`${testIdPrefix}-border-swatch-${sw.label.toLowerCase()}`}
                onClick={() => {
                  if (sw.value === 'none') {
                    onChange({ borderWidth: 0 });
                  } else {
                    onChange({
                      borderColor: sw.value,
                      borderWidth: borderWidth > 0 ? borderWidth : 3,
                    });
                  }
                }}
                className={`h-5 w-5 rounded-md border ${
                  isActive
                    ? 'scale-110 ring-2 ring-indigo-500'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
                style={{
                  backgroundColor: sw.value === 'none' ? '#ffffff' : sw.value,
                  backgroundImage:
                    sw.value === 'none'
                      ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                      : undefined,
                }}
              />
            );
          })}
          <input
            type="color"
            aria-label={`${testIdPrefix} custom border color`}
            data-testid={`${testIdPrefix}-border-color-picker`}
            value={borderColor}
            onChange={(e) =>
              onChange({
                borderColor: e.target.value,
                borderWidth: borderWidth > 0 ? borderWidth : 3,
              })
            }
            className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
          />
        </div>

        <div className="grid grid-cols-[1fr_auto] items-center gap-2">
          <input
            type="range"
            aria-label={`${testIdPrefix} border thickness`}
            data-testid={`${testIdPrefix}-border-width-slider`}
            min={0}
            max={16}
            step={1}
            value={borderWidth}
            onChange={(e) => {
              const nextW = Number(e.target.value);
              onChange({
                borderWidth: nextW,
                ...(nextW > 0 && !values.borderColor
                  ? { borderColor: '#4f46e5' }
                  : {}),
              });
            }}
            className="h-1.5 w-full accent-indigo-600"
          />
          {borderWidth > 0 && (
            <div className="flex items-center rounded-md bg-slate-200/70 p-0.5 dark:bg-slate-900">
              {BORDER_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`${testIdPrefix}-border-style-${st.id}`}
                  onClick={() => onChange({ borderStyle: st.id })}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                    borderStyle === st.id
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Corner Radius */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            Sudut (Radius)
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                { label: '0', val: 0 },
                { label: '12', val: 12 },
                { label: '24', val: 24 },
                { label: 'Bulat', val: clampedMaxRadius },
              ] as const
            ).map((p) => (
              <button
                key={p.label}
                type="button"
                data-testid={`${testIdPrefix}-radius-preset-${p.label.toLowerCase()}`}
                onClick={() => onChange({ cornerRadius: p.val })}
                className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                  values.cornerRadius === p.val
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300/70 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label={`${testIdPrefix} corner radius`}
            data-testid={`${testIdPrefix}-corner-radius-slider`}
            min={0}
            max={clampedMaxRadius}
            step={1}
            value={Math.min(clampedMaxRadius, cornerRadius)}
            onChange={(e) => onChange({ cornerRadius: Number(e.target.value) })}
            className="h-1.5 flex-1 accent-indigo-600"
          />
          <span className="font-mono-num w-8 text-right text-[10px] text-slate-500">
            {Math.round(Math.min(clampedMaxRadius, cornerRadius))}px
          </span>
        </div>
      </div>

      {/* 3. Shadow & Neon Glow */}
      <div className="space-y-1.5">
        <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          Shadow &amp; Glow
        </span>
        <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-900">
          {SHADOW_PRESETS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              data-testid={`${testIdPrefix}-shadow-${sp.id}`}
              onClick={() => {
                if (sp.id === 'none') {
                  onChange({ shadowPreset: 'none' });
                } else if (sp.id === 'glow') {
                  onChange({
                    shadowPreset: 'glow',
                    shadowColor:
                      values.shadowColor && values.shadowColor !== '#0f172a'
                        ? values.shadowColor
                        : borderWidth > 0
                          ? borderColor
                          : accentColor,
                    shadowBlur: 24,
                    shadowOpacity: 0.65,
                  });
                } else if (sp.id === 'hard') {
                  onChange({
                    shadowPreset: 'hard',
                    shadowColor: '#0f172a',
                    shadowBlur: 0,
                    shadowOpacity: 0.85,
                  });
                } else if (sp.id === 'lifted') {
                  onChange({
                    shadowPreset: 'lifted',
                    shadowColor: '#0f172a',
                    shadowBlur: 28,
                    shadowOpacity: 0.26,
                  });
                } else {
                  onChange({
                    shadowPreset: 'soft',
                    shadowColor: '#0f172a',
                    shadowBlur: 16,
                    shadowOpacity: 0.18,
                  });
                }
              }}
              className={`rounded-md py-1 text-[10px] font-semibold transition-colors ${
                shadowPreset === sp.id
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {sp.label}
            </button>
          ))}
        </div>

        {shadowPreset !== 'none' && (
          <div className="space-y-1.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {SHADOW_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`${testIdPrefix} shadow color ${c}`}
                  onClick={() => onChange({ shadowColor: c })}
                  className={`h-4 w-4 rounded-full border ${
                    shadowColor.toLowerCase() === c.toLowerCase()
                      ? 'scale-110 ring-2 ring-indigo-500'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <input
                type="color"
                aria-label={`${testIdPrefix} custom shadow color`}
                value={shadowColor}
                onChange={(e) => onChange({ shadowColor: e.target.value })}
                className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-0.5 block text-[10px] text-slate-500">
                  Blur ({shadowBlur}px)
                </span>
                <input
                  type="range"
                  aria-label={`${testIdPrefix} shadow blur`}
                  min={0}
                  max={48}
                  step={2}
                  value={shadowBlur}
                  onChange={(e) =>
                    onChange({ shadowBlur: Number(e.target.value) })
                  }
                  className="h-1.5 w-full accent-indigo-600"
                />
              </label>
              <label className="block">
                <span className="mb-0.5 block text-[10px] text-slate-500">
                  Intensitas ({Math.round(shadowOpacity * 100)}%)
                </span>
                <input
                  type="range"
                  aria-label={`${testIdPrefix} shadow intensity`}
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(shadowOpacity * 100)}
                  onChange={(e) =>
                    onChange({ shadowOpacity: Number(e.target.value) / 100 })
                  }
                  className="h-1.5 w-full accent-indigo-600"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
