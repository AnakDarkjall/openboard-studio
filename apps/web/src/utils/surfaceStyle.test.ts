import type { ImageObject } from '@openboard/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  extractTextToolDefaultsFromObject,
  useUserSettingsStore,
} from '../store/userSettingsStore';
import { generateBoardSvg } from './exportImport';
import {
  resolveBorderDash,
  resolveImageFrameMetrics,
  resolveShadowConfig,
  shadowConfigToCssBoxShadow,
  shadowConfigToCssDropShadow,
} from './surfaceStyle';
import { createTextObject } from './templateObjects';
import { deriveGradientCompanionColor } from './textListHelper';

function makeImage(partial: Partial<ImageObject> = {}): ImageObject {
  const now = new Date().toISOString();
  return {
    id: 'img-fx-1',
    type: 'image',
    assetId: 'ast-1',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    alt: 'Cat GIF',
    naturalWidth: 200,
    naturalHeight: 200,
    x: 0,
    y: 0,
    width: 200,
    height: 200,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    lockAspectRatio: true,
    groupId: null,
    frameId: null,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe('Unified Image & Text Surface Effects (Frame, Border, Radius, Shadow)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUserSettingsStore.setState({ savedTextStyles: [] });
  });

  it('computes Polaroid, Gradient, and Pill image frame metrics accurately', () => {
    const polaroid = resolveImageFrameMetrics(
      makeImage({ frameStyle: 'polaroid', backgroundColor: '#ffffff', framePadding: 12 }),
      deriveGradientCompanionColor
    );
    expect(polaroid.hasBackdrop).toBe(true);
    expect(polaroid.padTop).toBe(12);
    expect(polaroid.padBottom).toBeGreaterThan(polaroid.padTop);
    expect(polaroid.innerW).toBe(200 - 24);

    const grad = resolveImageFrameMetrics(
      makeImage({ frameStyle: 'gradient', backgroundColor: '#4f46e5', cornerRadius: 24 }),
      deriveGradientCompanionColor
    );
    expect(grad.secondaryColor).toBeTruthy();
    expect(grad.outerRadius).toBe(24);

    const circle = resolveImageFrameMetrics(
      makeImage({ cornerRadius: 999 }),
      deriveGradientCompanionColor
    );
    expect(circle.outerRadius).toBe(100); // clamped to min(w, h) / 2
  });

  it('resolves border dash patterns and shadow/glow presets for Konva & CSS', () => {
    expect(resolveBorderDash('solid', 4)).toBeUndefined();
    expect(resolveBorderDash('dashed', 4)).toEqual([12, 8]);
    expect(resolveBorderDash('dotted', 4)).toEqual([4, 9]);

    expect(resolveShadowConfig({ shadowPreset: 'none' })).toBeNull();

    const hard = resolveShadowConfig({ shadowPreset: 'hard' });
    expect(hard).toMatchObject({ blur: 0, offsetX: 6, offsetY: 6 });

    const glow = resolveShadowConfig({
      shadowPreset: 'glow',
      borderColor: '#ec4899',
    });
    expect(glow?.color).toBe('#ec4899');
    expect(shadowConfigToCssBoxShadow(glow)).toContain('24px');
    expect(shadowConfigToCssDropShadow(glow)).toContain('drop-shadow(');
  });

  it('exports framed/bordered/shadowed Image and Text objects faithfully to SVG', () => {
    const img = makeImage({
      frameStyle: 'gradient',
      backgroundColor: '#4f46e5',
      backgroundSecondaryColor: '#06b6d4',
      framePadding: 10,
      cornerRadius: 20,
      borderColor: '#ffffff',
      borderWidth: 4,
      borderStyle: 'dashed',
      shadowPreset: 'glow',
      shadowColor: '#06b6d4',
    });
    const txt = createTextObject({
      id: 'txt-fx-1',
      x: 260,
      y: 0,
      text: 'Neon Card',
      backgroundColor: '#fef08a',
      backgroundStyle: 'solid',
      borderColor: '#0f172a',
      borderWidth: 3,
      borderStyle: 'dotted',
      cornerRadius: 18,
      shadowPreset: 'hard',
    });

    const { svg } = generateBoardSvg({ [img.id]: img, [txt.id]: txt });

    // Image SVG includes rounded clipPath, linearGradient frame, dashed border & feDropShadow
    expect(svg).toContain('clipPath id="imgclip-img-fx-1"');
    expect(svg).toContain('linearGradient id="imggrad-img-fx-1"');
    expect(svg).toContain('stroke-dasharray="12 8"');
    expect(svg).toContain('filter id="imgsh-img-fx-1"');

    // Text SVG includes custom cornerRadius, dotted border & hard shadow filter
    expect(svg).toContain('rx="18"');
    expect(svg).toContain('stroke-dasharray="3 7"');
    expect(svg).toContain('filter id="tsh-txt-fx-1"');
  });

  it('preserves Text Box border, radius, and shadow inside defaults and Saved Text Style Presets', () => {
    const txt = createTextObject({
      x: 0,
      y: 0,
      text: 'Styled Header',
      backgroundColor: '#bae6fd',
      backgroundStyle: 'pill',
      borderColor: '#0284c7',
      borderWidth: 3,
      borderStyle: 'dashed',
      cornerRadius: 22,
      shadowPreset: 'glow',
      shadowColor: '#0284c7',
      shadowBlur: 26,
      shadowOpacity: 0.7,
    });

    const defaults = extractTextToolDefaultsFromObject(txt);
    expect(defaults.textBorderColor).toBe('#0284c7');
    expect(defaults.textBorderWidth).toBe(3);
    expect(defaults.textBorderStyle).toBe('dashed');
    expect(defaults.textCornerRadius).toBe(22);
    expect(defaults.textShadowPreset).toBe('glow');

    const preset = useUserSettingsStore
      .getState()
      .saveTextStylePreset('Neon Pill', txt);
    expect(preset.borderColor).toBe('#0284c7');
    expect(preset.borderWidth).toBe(3);
    expect(preset.borderStyle).toBe('dashed');
    expect(preset.cornerRadius).toBe(22);
    expect(preset.shadowPreset).toBe('glow');
  });
});
