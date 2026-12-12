import type {
  BorderLineStyle,
  ImageFrameStyle,
  ImageObject,
  ObjectShadowPreset,
  SurfaceDecorationProps,
} from '@openboard/shared';

export interface ResolvedShadowConfig {
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
}

export interface ImageFrameMetrics {
  frameStyle: ImageFrameStyle;
  bgColor?: string;
  secondaryColor?: string;
  bgOpacity: number;
  hasBackdrop: boolean;
  padTop: number;
  padRight: number;
  padBottom: number;
  padLeft: number;
  innerX: number;
  innerY: number;
  innerW: number;
  innerH: number;
  outerRadius: number;
  innerRadius: number;
  borderWidth: number;
  borderColor?: string;
  borderStyle: BorderLineStyle;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace('#', '');
  const a = Math.max(0, Math.min(1, alpha));
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
    }
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
    }
  }
  return hex;
}

export function resolveBorderDash(
  style: BorderLineStyle | undefined,
  strokeWidth: number
): number[] | undefined {
  const sw = Math.max(1, strokeWidth);
  if (style === 'dashed') {
    return [Math.max(8, Math.round(sw * 3)), Math.max(5, Math.round(sw * 2))];
  }
  if (style === 'dotted') {
    return [Math.max(1.5, Math.round(sw)), Math.max(5, Math.round(sw * 2.2))];
  }
  return undefined;
}

export function resolveShadowConfig(
  props: SurfaceDecorationProps,
  accentFallback = '#6366f1'
): ResolvedShadowConfig | null {
  const preset: ObjectShadowPreset = props.shadowPreset ?? 'none';
  if (preset === 'none') return null;

  if (preset === 'soft') {
    return {
      color: props.shadowColor || '#0f172a',
      blur: props.shadowBlur ?? 16,
      offsetX: 0,
      offsetY: 6,
      opacity: props.shadowOpacity ?? 0.18,
    };
  }
  if (preset === 'lifted') {
    return {
      color: props.shadowColor || '#0f172a',
      blur: props.shadowBlur ?? 28,
      offsetX: 0,
      offsetY: 14,
      opacity: props.shadowOpacity ?? 0.26,
    };
  }
  if (preset === 'hard') {
    return {
      color: props.shadowColor || '#0f172a',
      blur: props.shadowBlur ?? 0,
      offsetX: 6,
      offsetY: 6,
      opacity: props.shadowOpacity ?? 0.85,
    };
  }
  // Neon Glow
  return {
    color: props.shadowColor || props.borderColor || accentFallback,
    blur: props.shadowBlur ?? 24,
    offsetX: 0,
    offsetY: 0,
    opacity: props.shadowOpacity ?? 0.65,
  };
}

export function shadowConfigToCssBoxShadow(
  shadow: ResolvedShadowConfig | null
): string | undefined {
  if (!shadow) return undefined;
  return `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${hexToRgba(shadow.color, shadow.opacity)}`;
}

export function shadowConfigToCssDropShadow(
  shadow: ResolvedShadowConfig | null
): string | undefined {
  if (!shadow) return undefined;
  // CSS drop-shadow blur feels stronger than Konva canvas blur; halve slightly for parity
  const cssBlur = Math.round(shadow.blur * 0.65);
  return `drop-shadow(${shadow.offsetX}px ${shadow.offsetY}px ${cssBlur}px ${hexToRgba(shadow.color, shadow.opacity)})`;
}

export function resolveImageFrameMetrics(
  obj: ImageObject,
  deriveSecondary: (hex: string) => string
): ImageFrameMetrics {
  const w = Math.max(16, obj.width);
  const h = Math.max(16, obj.height);
  const frameStyle: ImageFrameStyle = obj.frameStyle ?? 'none';
  const rawBg =
    obj.backgroundColor && obj.backgroundColor !== 'transparent'
      ? obj.backgroundColor
      : undefined;

  const hasBackdrop =
    frameStyle !== 'none'
      ? true
      : Boolean(rawBg);

  const bgColor =
    rawBg ??
    (frameStyle === 'polaroid' || frameStyle === 'sticker'
      ? '#ffffff'
      : frameStyle === 'glass'
        ? '#f8fafc'
        : frameStyle !== 'none'
          ? '#e0e7ff'
          : undefined);

  const secondaryColor =
    frameStyle === 'gradient' && bgColor
      ? obj.backgroundSecondaryColor || deriveSecondary(bgColor)
      : undefined;

  const bgOpacity = Math.max(0.1, Math.min(1, obj.backgroundOpacity ?? 1));

  const defaultPad = hasBackdrop
    ? frameStyle === 'polaroid'
      ? 10
      : frameStyle === 'sticker'
        ? 8
        : frameStyle === 'outline'
          ? 8
          : 10
    : 0;
  const pad = Math.max(
    0,
    Math.min(Math.floor(Math.min(w, h) * 0.3), obj.framePadding ?? defaultPad)
  );
  const polaroidExtraBottom =
    frameStyle === 'polaroid'
      ? Math.min(Math.floor(h * 0.28), Math.max(18, Math.round(h * 0.14)))
      : 0;

  const padTop = pad;
  const padRight = pad;
  const padLeft = pad;
  const padBottom = pad + polaroidExtraBottom;

  const innerW = Math.max(12, w - padLeft - padRight);
  const innerH = Math.max(12, h - padTop - padBottom);

  const maxOuterRadius = Math.min(w, h) / 2;
  const defaultOuterRadius =
    frameStyle === 'pill'
      ? maxOuterRadius
      : frameStyle === 'polaroid'
        ? 6
        : frameStyle === 'glass' || frameStyle === 'sticker' || frameStyle === 'gradient'
          ? 16
          : hasBackdrop
            ? 12
            : 4;

  const outerRadius = Math.max(
    0,
    Math.min(maxOuterRadius, obj.cornerRadius ?? defaultOuterRadius)
  );
  const innerRadius = Math.max(
    0,
    Math.min(Math.min(innerW, innerH) / 2, Math.max(0, outerRadius - Math.round(pad * 0.55)))
  );

  const borderWidth = Math.max(0, Math.min(20, obj.borderWidth ?? 0));
  const borderColor = borderWidth > 0 ? obj.borderColor || '#4f46e5' : undefined;
  const borderStyle: BorderLineStyle = obj.borderStyle ?? 'solid';

  return {
    frameStyle,
    bgColor,
    secondaryColor,
    bgOpacity,
    hasBackdrop,
    padTop,
    padRight,
    padBottom,
    padLeft,
    innerX: padLeft,
    innerY: padTop,
    innerW,
    innerH,
    outerRadius,
    innerRadius,
    borderWidth,
    borderColor,
    borderStyle,
  };
}
