import type { TextBackgroundStyle, TextObject } from '@openboard/shared';
import { parseListLine } from './textListHelper';

/**
 * Word-wrapping, balanced Miro/Figma padding, & hanging-indent layout engine for
 * canvas Text objects so:
 * 1. Plain text boxes hug text tightly (growing AND shrinking smoothly horizontally
 *    and vertically like Miro / Figma, with zero bloated dead whitespace).
 * 2. Styled boxes (Highlight Background / Border) get clean, balanced card padding
 *    identical between Konva canvas rendering and the transparent InlineTextEditor.
 * 3. List items (`-`, `*`, `•`, `1.`, `[ ]`) render with crisp spacing between
 *    marker & text AND true hanging indent.
 */

export interface TextBoxPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const DEFAULT_MAX_AUTO_TEXT_WIDTH = 560;

export function hasTextBoxVisualBackground(
  obj: Pick<TextObject, 'backgroundColor' | 'backgroundStyle' | 'backgroundImageSrc'>
): boolean {
  const bgStyle = obj.backgroundStyle ?? 'solid';
  if (bgStyle === 'image') {
    return Boolean(obj.backgroundImageSrc);
  }
  return Boolean(obj.backgroundColor && obj.backgroundColor !== 'transparent');
}

/**
 * Single source of truth for Text Box inner padding shared by BoardObjectNode,
 * InlineTextEditor, InfiniteCanvas, and PropertiesPanel so edit mode & canvas
 * rendering match pixel-for-pixel with clean Miro/Figma proportions.
 */
export function getTextBoxPadding(params: {
  hasVisualBg?: boolean;
  backgroundStyle?: TextBackgroundStyle;
  borderWidth?: number;
}): TextBoxPadding {
  const hasVisualBg = Boolean(params.hasVisualBg);
  const bgStyle = params.backgroundStyle ?? 'solid';
  const borderWidth = Math.max(0, Math.min(20, params.borderWidth ?? 0));

  if (!hasVisualBg && borderWidth <= 0) {
    // Tight, balanced breathing margin for plain transparent canvas text (Miro / Figma style)
    return { top: 4, right: 6, bottom: 4, left: 6 };
  }

  const padY =
    borderWidth > 0 ? Math.max(8, Math.round(borderWidth / 2) + 5) : 7;
  const padLeft =
    hasVisualBg && (bgStyle === 'accent-bar' || bgStyle === 'pill')
      ? 14
      : borderWidth > 0
        ? Math.max(10, Math.round(borderWidth / 2) + 7)
        : 10;
  const padRight =
    hasVisualBg && bgStyle === 'pill'
      ? 14
      : borderWidth > 0
        ? Math.max(10, Math.round(borderWidth / 2) + 7)
        : 10;

  return { top: padY, right: padRight, bottom: padY, left: padLeft };
}

export function applyTextCaseTransform(
  text: string,
  textTransform?: 'none' | 'uppercase' | 'lowercase'
): string {
  if (!text) return '';
  if (textTransform === 'uppercase') return text.toUpperCase();
  if (textTransform === 'lowercase') return text.toLowerCase();
  return text;
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx !== undefined) {
    return cachedMeasureCtx;
  }
  if (typeof document === 'undefined') {
    cachedMeasureCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    cachedMeasureCtx = canvas.getContext('2d');
  } catch {
    cachedMeasureCtx = null;
  }
  return cachedMeasureCtx;
}

export function measureStringWidth(
  str: string,
  fontSize: number,
  fontSpec: string,
  isMono: boolean,
  letterSpacing = 0
): number {
  const extraLetter = Math.max(0, str.length - 1) * letterSpacing;
  const ctx = getMeasureContext();
  if (ctx && typeof ctx.measureText === 'function') {
    ctx.font = fontSpec;
    const measured = ctx.measureText(str).width;
    if (Number.isFinite(measured) && measured > 0) {
      return measured + extraLetter;
    }
  }
  return str.length * fontSize * (isMono ? 0.62 : 0.56) + extraLetter;
}

function countWrappedLines(
  text: string,
  maxWidth: number,
  fontSize: number,
  fontSpec: string,
  isMono: boolean,
  letterSpacing = 0
): number {
  if (!text) return 1;
  const safeMaxW = Math.max(24, maxWidth);
  const words = text.split(/(\s+)/);
  let currentLine = '';
  let linesCount = 0;

  for (const token of words) {
    if (!token) continue;
    const candidate = currentLine + token;
    const candW = measureStringWidth(
      candidate,
      fontSize,
      fontSpec,
      isMono,
      letterSpacing
    );
    if (candW <= safeMaxW || !currentLine) {
      if (!currentLine && candW > safeMaxW) {
        const chunks = Math.max(1, Math.ceil(candW / safeMaxW));
        linesCount += chunks - 1;
        currentLine = token.slice(Math.floor((token.length * (chunks - 1)) / chunks));
      } else {
        currentLine = candidate;
      }
    } else {
      linesCount += 1;
      currentLine = token.trimStart();
    }
  }
  return linesCount + 1;
}

export interface TextParagraphLayout {
  y: number;
  lineCount: number;
  isList: boolean;
  marker?: string;
  markerX: number;
  textX: number;
  textWidth: number;
  text: string;
}

/**
 * Computes exact Y offsets and hanging-indent X/width coordinates for every
 * paragraph in a Text Box so list markers have clear horizontal breathing room
 * and wrapped list text stays cleanly aligned with the text body (not the marker).
 */
export function computeTextParagraphLayouts(params: {
  text: string;
  innerWidth: number;
  fontSize: number;
  fontFamily: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  lineHeight?: number;
  letterSpacing?: number;
  baseX?: number;
  baseY?: number;
}): { paragraphs: TextParagraphLayout[]; totalHeight: number } {
  const lineHeight = params.lineHeight ?? 1.35;
  const letterSpacing = params.letterSpacing ?? 0;
  const baseX = params.baseX ?? 0;
  const baseY = params.baseY ?? 0;
  const innerWidth = Math.max(28, params.innerWidth);
  const isMono = /mono/i.test(params.fontFamily);
  const fontSpec = `${params.fontStyle ?? 'normal'} ${params.fontWeight ?? 'normal'} ${params.fontSize}px ${params.fontFamily}`;
  const singleLinePx = params.fontSize * lineHeight;

  const rawLines = (params.text || ' ').split('\n');
  const paragraphs: TextParagraphLayout[] = [];
  let curY = baseY;

  for (const rawLine of rawLines) {
    const parsed = parseListLine(rawLine);
    if (parsed) {
      const listBaseInset = Math.max(6, Math.round(params.fontSize * 0.35));
      const nestedIndent =
        parsed.indentLevel * Math.max(14, Math.round(params.fontSize * 0.9));
      const markerX = baseX + listBaseInset + nestedIndent;

      const markerW = measureStringWidth(
        parsed.displayMarker,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );
      const markerGap = Math.max(10, Math.round(params.fontSize * 0.52));
      const markerColW = Math.max(
        Math.ceil(params.fontSize * 1.1),
        Math.ceil(markerW + markerGap)
      );

      const textX = markerX + markerColW;
      const textWidth = Math.max(28, baseX + innerWidth - textX);
      const lineCount = countWrappedLines(
        parsed.body,
        textWidth,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );

      paragraphs.push({
        y: curY,
        lineCount,
        isList: true,
        marker: parsed.displayMarker,
        markerX,
        textX,
        textWidth,
        text: parsed.body,
      });
      curY += lineCount * singleLinePx;
    } else {
      const lineCount = countWrappedLines(
        rawLine,
        innerWidth,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );
      paragraphs.push({
        y: curY,
        lineCount,
        isList: false,
        markerX: baseX,
        textX: baseX,
        textWidth: innerWidth,
        text: rawLine,
      });
      curY += lineCount * singleLinePx;
    }
  }

  return {
    paragraphs,
    totalHeight: Math.max(singleLinePx, curY - baseY),
  };
}

/**
 * Measures the natural unwrapped width of the widest explicit line in `text`
 * (including list marker hanging-indent gutter if the line is a list item).
 */
export function measureNaturalTextContentWidth(params: {
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  letterSpacing?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase';
}): number {
  const transformed = applyTextCaseTransform(params.text, params.textTransform);
  if (!transformed) return 0;

  const isMono = /mono/i.test(params.fontFamily);
  const letterSpacing = params.letterSpacing ?? 0;
  const fontSpec = `${params.fontStyle ?? 'normal'} ${params.fontWeight ?? 'normal'} ${params.fontSize}px ${params.fontFamily}`;
  const rawLines = transformed.split('\n');
  let maxW = 0;

  for (const rawLine of rawLines) {
    const parsed = parseListLine(rawLine);
    if (parsed) {
      const listBaseInset = Math.max(6, Math.round(params.fontSize * 0.35));
      const nestedIndent =
        parsed.indentLevel * Math.max(14, Math.round(params.fontSize * 0.9));
      const markerW = measureStringWidth(
        parsed.displayMarker,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );
      const markerGap = Math.max(10, Math.round(params.fontSize * 0.52));
      const markerColW = Math.max(
        Math.ceil(params.fontSize * 1.1),
        Math.ceil(markerW + markerGap)
      );
      const bodyW = measureStringWidth(
        parsed.body,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );
      maxW = Math.max(maxW, listBaseInset + nestedIndent + markerColW + bodyW);
    } else {
      const lineW = measureStringWidth(
        rawLine,
        params.fontSize,
        fontSpec,
        isMono,
        letterSpacing
      );
      maxW = Math.max(maxW, lineW);
    }
  }

  // Slight buffer for italic overhang / webfont kerning variance
  const italicExtra = params.fontStyle === 'italic' ? Math.ceil(params.fontSize * 0.16) : 0;
  return Math.ceil(maxW + italicExtra);
}

export function estimateTextBoxHeight(params: {
  text: string;
  width: number;
  fontSize: number;
  fontFamily: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase';
  padding?: number | TextBoxPadding;
}): number {
  const pad: TextBoxPadding =
    typeof params.padding === 'number'
      ? {
          top: params.padding,
          right: params.padding,
          bottom: params.padding,
          left: params.padding,
        }
      : params.padding ?? { top: 4, right: 6, bottom: 4, left: 6 };
  const lineHeight = params.lineHeight ?? 1.35;
  const transformed = applyTextCaseTransform(params.text, params.textTransform);
  const { totalHeight } = computeTextParagraphLayouts({
    text: transformed,
    innerWidth: Math.max(24, params.width - pad.left - pad.right),
    fontSize: params.fontSize,
    fontFamily: params.fontFamily,
    fontWeight: params.fontWeight,
    fontStyle: params.fontStyle,
    lineHeight,
    letterSpacing: params.letterSpacing,
  });

  const singleLinePx = params.fontSize * lineHeight;
  return Math.max(
    Math.ceil(singleLinePx + pad.top + pad.bottom + 2),
    Math.ceil(totalHeight + pad.top + pad.bottom + 2)
  );
}

/**
 * Computes tight Miro/Figma-style auto-hugging width & height for a Text Box.
 * - When `autoWidth` is true, width expands smoothly up to `maxAutoWidth` as text
 *   grows and shrinks neatly to hug shorter lines.
 * - When `autoWidth` is false (user manually dragged resize handles), preserves
 *   `currentWidth` and tightly hugs height to the wrapped lines.
 */
export function estimateTextBoxAutoSize(params: {
  text: string;
  currentWidth: number;
  autoWidth: boolean;
  fontSize: number;
  fontFamily: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase';
  padding?: TextBoxPadding;
  minWidth?: number;
  maxAutoWidth?: number;
}): { width: number; height: number } {
  const pad = params.padding ?? { top: 4, right: 6, bottom: 4, left: 6 };
  const minW =
    params.minWidth ??
    Math.max(44, Math.ceil(params.fontSize * 1.8 + pad.left + pad.right));
  const maxW = params.maxAutoWidth ?? DEFAULT_MAX_AUTO_TEXT_WIDTH;

  let width = Math.max(36, Math.round(params.currentWidth));
  if (params.autoWidth) {
    const naturalContentW = measureNaturalTextContentWidth({
      text: params.text,
      fontSize: params.fontSize,
      fontFamily: params.fontFamily,
      fontWeight: params.fontWeight,
      fontStyle: params.fontStyle,
      letterSpacing: params.letterSpacing,
      textTransform: params.textTransform,
    });
    const desiredW =
      naturalContentW > 0
        ? Math.ceil(naturalContentW + pad.left + pad.right + 8)
        : Math.max(minW, Math.ceil(params.fontSize * 2.6 + pad.left + pad.right));
    width = Math.max(minW, Math.min(maxW, desiredW));
  }

  const height = estimateTextBoxHeight({
    text: params.text,
    width,
    fontSize: params.fontSize,
    fontFamily: params.fontFamily,
    fontWeight: params.fontWeight,
    fontStyle: params.fontStyle,
    lineHeight: params.lineHeight,
    letterSpacing: params.letterSpacing,
    textTransform: params.textTransform,
    padding: pad,
  });

  return { width, height };
}
