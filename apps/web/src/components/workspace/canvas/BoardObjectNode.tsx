import {
  isInteractiveFormatObject,
  type BoardObject,
  type FrameObject,
  type FreehandObject,
  type ImageObject,
  type InteractiveFormatObject,
  type ShapeObject,
  type StickyNoteObject,
  type TextObject,
} from '@openboard/shared';
import type Konva from 'konva';
import React, { useEffect, useState } from 'react';
import {
  Arrow,
  Ellipse,
  Group,
  Image as KonvaImage,
  Line,
  Rect,
  RegularPolygon,
  Shape,
  Text,
} from 'react-konva';
import { traceCropShapeCanvasPath } from '../../../utils/imageCrop';
import {
  buildVariableStrokeOutline,
  computeFreehandArrowhead,
} from '../../../utils/smartInk';
import { isAnimatedImageUrl } from '../../../utils/stickerCatalog';
import {
  resolveBorderDash,
  resolveImageFrameMetrics,
  resolveShadowConfig,
} from '../../../utils/surfaceStyle';
import {
  computeTextParagraphLayouts,
  getTextBoxPadding,
  hasTextBoxVisualBackground,
} from '../../../utils/textLayout';
import {
  deriveGradientCompanionColor,
  hasAnyListLine,
} from '../../../utils/textListHelper';

const imageCache = new Map<string, HTMLImageElement>();

function useLoadedImage(src: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(() =>
    src ? imageCache.get(src) ?? null : null
  );

  useEffect(() => {
    if (!src) {
      setImg(null);
      return;
    }
    const cached = imageCache.get(src);
    if (cached && cached.complete) {
      setImg(cached);
      return;
    }
    let cancelled = false;
    const el = new window.Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => {
      imageCache.set(src, el);
      if (!cancelled) {
        setImg(el);
      }
    };
    el.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return img;
}

export interface BoardObjectNodeProps {
  object: BoardObject;
  isSelected: boolean;
  isEditing: boolean;
  isCropping?: boolean;
  /** True when InteractiveFormatsOverlay is actively rendering DOM format widgets on top */
  formatOverlayActive?: boolean;
  canDrag: boolean;
  lowDetail?: boolean;
  registerNodeRef: (id: string, node: Konva.Node | null) => void;
  onSelect: (id: string, additive: boolean) => void;
  onStartEdit: (id: string) => void;
  onDragStartObj: (id: string) => void;
  onDragMoveObj: (id: string, x: number, y: number) => void;
  onDragEndObj: (id: string, x: number, y: number) => void;
  onTransformEndObj: (id: string, node: Konva.Node) => void;
  onContextMenuObj: (id: string, evt: PointerEvent) => void;
  onHoverChange?: (id: string | null) => void;
}

const StickyContent: React.FC<{
  obj: StickyNoteObject;
  isEditing: boolean;
  lowDetail: boolean;
}> = ({ obj, isEditing, lowDetail }) => {
  const style = obj.stickyStyle ?? 'classic';
  const shape = obj.stickyShape ?? 'square';
  const isNeon = style === 'neon';
  const isGlass = style === 'glass';
  const isGradient = style === 'gradient';
  const isLined = style === 'lined';
  const isTaped = style === 'taped';
  const isPaper = style === 'paper';

  const foldSize = Math.min(20, obj.width * 0.14, obj.height * 0.14);
  const cornerRadius: number | number[] =
    shape === 'rounded'
      ? 18
      : style === 'classic'
        ? [8, 8, 2, 8]
        : 10;

  const companionColor = isGradient
    ? deriveGradientCompanionColor(obj.fill)
    : undefined;
  const resolvedTextColor = isNeon ? '#f8fafc' : obj.textColor;
  const resolvedFontFamily = obj.fontFamily || 'Inter, sans-serif';
  const fontStyleStr =
    `${obj.fontWeight === 'bold' ? 'bold ' : ''}${obj.fontStyle === 'italic' ? 'italic' : ''}`.trim() ||
    'normal';

  const hasBadge = Boolean(obj.headerBadge && obj.headerBadge.trim());
  const reactionEntries = obj.reactions
    ? Object.entries(obj.reactions).filter(([, count]) => count > 0)
    : [];
  const tags = obj.tags?.filter(Boolean) ?? [];
  const hasFooter =
    reactionEntries.length > 0 ||
    tags.length > 0 ||
    Boolean(obj.showAuthor && obj.authorName);

  const topPad = hasBadge ? 38 : isTaped ? 20 : 14;
  const bottomPad = hasFooter ? 34 : 14;

  // Format markdown checklist markers cleanly for display on canvas
  const displayText = obj.text
    .replace(/^(\s*)\[\s?\]\s+/gm, '$1☐ ')
    .replace(/^(\s*)\[[xX]\]\s+/gm, '$1☑ ');

  // Generate ruled notebook lines when stickyStyle === 'lined'
  const ruledYs: number[] = [];
  if (isLined && !lowDetail) {
    const step = Math.max(18, Math.round(obj.fontSize * 1.4));
    for (let y = topPad + step; y < obj.height - bottomPad; y += step) {
      ruledYs.push(y);
    }
  }

  const badgeText = obj.headerBadge?.trim() ?? '';
  const badgeW = Math.min(
    obj.width - 28,
    Math.max(54, badgeText.length * 7.2 + 18)
  );

  // Build compact footer line string for tags + reactions + author
  const footerLeft = [
    ...reactionEntries.map(([emoji, count]) => `${emoji} ${count}`),
    ...tags.slice(0, 3).map((t) => (t.startsWith('#') ? t : `#${t}`)),
  ].join('  ');

  return (
    <>
      {/* Main Sticky Card Surface */}
      <Rect
        width={obj.width}
        height={obj.height}
        fill={isNeon ? '#0f172a' : isGradient ? undefined : obj.fill}
        fillLinearGradientStartPoint={isGradient ? { x: 0, y: 0 } : undefined}
        fillLinearGradientEndPoint={
          isGradient ? { x: obj.width, y: obj.height } : undefined
        }
        fillLinearGradientColorStops={
          isGradient && companionColor
            ? [0, obj.fill, 1, companionColor]
            : undefined
        }
        opacity={isGlass ? 0.78 : 1}
        cornerRadius={cornerRadius}
        shadowEnabled={!lowDetail}
        shadowColor={isNeon ? obj.fill : '#0f172a'}
        shadowBlur={isNeon ? 20 : isPaper ? 22 : 14}
        shadowOpacity={isNeon ? 0.52 : isPaper ? 0.2 : 0.14}
        shadowOffsetY={isNeon ? 0 : isPaper ? 9 : 5}
        shadowForStrokeEnabled={false}
        perfectDrawEnabled={false}
        stroke={
          isNeon
            ? obj.fill
            : isGlass
              ? 'rgba(255, 255, 255, 0.85)'
              : 'rgba(15, 23, 42, 0.08)'
        }
        strokeWidth={isNeon ? 2 : isGlass ? 1.5 : 1}
      />

      {/* Top accent strip for Neon / Paper styles */}
      {isNeon && (
        <Rect
          x={0}
          y={0}
          width={obj.width}
          height={5}
          fill={obj.fill}
          cornerRadius={[10, 10, 0, 0]}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      {isPaper && (
        <Rect
          x={0}
          y={0}
          width={obj.width}
          height={8}
          fill="rgba(15, 23, 42, 0.05)"
          cornerRadius={[10, 10, 0, 0]}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Translucent masking tape strip for Taped aesthetic style */}
      {isTaped && (
        <Rect
          x={obj.width / 2 - 28}
          y={-9}
          width={56}
          height={18}
          rotation={-3}
          fill="rgba(255, 255, 255, 0.68)"
          stroke="rgba(148, 163, 184, 0.32)"
          strokeWidth={1}
          cornerRadius={2}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {/* Ruled notebook lines for Lined style */}
      {isLined &&
        ruledYs.map((ly) => (
          <Line
            key={ly}
            points={[14, ly, obj.width - 14, ly]}
            stroke="rgba(15, 23, 42, 0.1)"
            strokeWidth={1}
            listening={false}
            perfectDrawEnabled={false}
          />
        ))}

      {/* Classic subtle folded corner accent */}
      {style === 'classic' && shape !== 'rounded' && (
        <Line
          points={[
            obj.width - foldSize,
            obj.height,
            obj.width,
            obj.height - foldSize,
            obj.width - foldSize,
            obj.height - foldSize,
          ]}
          closed
          fill="rgba(15, 23, 42, 0.09)"
          perfectDrawEnabled={false}
          listening={false}
        />
      )}

      {/* Optional Top Priority / Category Badge Pill */}
      {hasBadge && (
        <>
          <Rect
            x={14}
            y={isTaped ? 14 : 11}
            width={badgeW}
            height={20}
            fill={isNeon ? obj.fill : 'rgba(15, 23, 42, 0.1)'}
            opacity={isNeon ? 0.25 : 1}
            cornerRadius={10}
            listening={false}
            perfectDrawEnabled={false}
          />
          <Text
            x={14}
            y={isTaped ? 14 : 11}
            width={badgeW}
            height={20}
            text={badgeText}
            fontSize={10.5}
            fontStyle="bold"
            fontFamily="Inter, sans-serif"
            fill={isNeon ? obj.fill : resolvedTextColor}
            align="center"
            verticalAlign="middle"
            ellipsis
            listening={false}
            perfectDrawEnabled={false}
          />
        </>
      )}

      {/* Main Editable Note Text */}
      {!isEditing && (
        <Text
          x={14}
          y={topPad}
          width={Math.max(20, obj.width - 28)}
          height={Math.max(20, obj.height - topPad - bottomPad)}
          text={displayText}
          fontSize={obj.fontSize}
          fontFamily={resolvedFontFamily}
          fontStyle={fontStyleStr}
          lineHeight={1.4}
          fill={resolvedTextColor}
          align={obj.textAlign}
          wrap="word"
          ellipsis
          perfectDrawEnabled={false}
          listening={false}
        />
      )}

      {/* Optional Bottom Footer (Reactions, Tags & Author Signature) */}
      {hasFooter && !lowDetail && (
        <>
          <Line
            points={[14, obj.height - 28, obj.width - 14, obj.height - 28]}
            stroke={isNeon ? 'rgba(248, 250, 252, 0.12)' : 'rgba(15, 23, 42, 0.08)'}
            strokeWidth={1}
            listening={false}
            perfectDrawEnabled={false}
          />
          {footerLeft && (
            <Text
              x={14}
              y={obj.height - 23}
              width={
                obj.showAuthor && obj.authorName
                  ? Math.max(40, obj.width - 88)
                  : Math.max(40, obj.width - 28)
              }
              height={16}
              text={footerLeft}
              fontSize={10.5}
              fontFamily="Inter, sans-serif"
              fill={resolvedTextColor}
              opacity={0.82}
              ellipsis
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
          {obj.showAuthor && obj.authorName && (
            <Text
              x={14}
              y={obj.height - 23}
              width={Math.max(40, obj.width - 28)}
              height={16}
              text={`— ${obj.authorName}`}
              fontSize={10}
              fontStyle="italic"
              fontFamily="Inter, sans-serif"
              fill={resolvedTextColor}
              opacity={0.62}
              align="right"
              ellipsis
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
        </>
      )}
    </>
  );
};

function computeCoverCrop(
  natW: number,
  natH: number,
  boxW: number,
  boxH: number
): { x: number; y: number; width: number; height: number } {
  if (natW <= 0 || natH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, width: Math.max(1, natW), height: Math.max(1, natH) };
  }
  const imgRatio = natW / natH;
  const boxRatio = boxW / boxH;
  if (imgRatio > boxRatio) {
    const cropW = natH * boxRatio;
    return { x: (natW - cropW) / 2, y: 0, width: cropW, height: natH };
  }
  const cropH = natW / boxRatio;
  return { x: 0, y: (natH - cropH) / 2, width: natW, height: cropH };
}

const TextContent: React.FC<{
  obj: TextObject;
  isSelected: boolean;
  isEditing: boolean;
}> = ({ obj, isSelected, isEditing }) => {
  const bgStyle = obj.backgroundStyle ?? 'solid';
  const bgImg = useLoadedImage(
    bgStyle === 'image' ? (obj.backgroundImageSrc ?? null) : null
  );

  const fontStyle =
    obj.fontWeight === 'bold' && obj.fontStyle === 'italic'
      ? 'bold italic'
      : obj.fontWeight === 'bold'
        ? 'bold'
        : obj.fontStyle === 'italic'
          ? 'italic'
          : 'normal';

  const bgColor =
    obj.backgroundColor && obj.backgroundColor !== 'transparent'
      ? obj.backgroundColor
      : undefined;
  const bgOpacity = Math.max(0.1, Math.min(1, obj.backgroundOpacity ?? 1));
  const hasVisualBg = hasTextBoxVisualBackground(obj);

  const w = obj.width;
  const h = Math.max(24, obj.height);
  const borderWidth = Math.max(0, Math.min(20, obj.borderWidth ?? 0));
  const borderColor = borderWidth > 0 ? obj.borderColor || '#4f46e5' : undefined;
  const borderDash =
    borderWidth > 0 ? resolveBorderDash(obj.borderStyle, borderWidth) : undefined;
  const shadow = resolveShadowConfig(obj, bgColor || '#6366f1');
  const maxRadius = Math.min(w, h) / 2;
  const defaultRadius =
    bgStyle === 'pill'
      ? Math.min(28, h / 2)
      : bgStyle === 'glass' || bgStyle === 'sticker'
        ? 14
        : bgStyle === 'gradient' || bgStyle === 'image'
          ? 12
          : bgStyle === 'outline'
            ? 10
            : 8;
  const resolvedRadius =
    obj.cornerRadius !== undefined
      ? Math.max(0, Math.min(maxRadius, obj.cornerRadius))
      : defaultRadius;

  const hasBoxSurface = hasVisualBg || borderWidth > 0;
  const textPad = getTextBoxPadding({
    hasVisualBg,
    backgroundStyle: bgStyle,
    borderWidth,
  });
  const padY = textPad.top;
  const padLeft = textPad.left;
  const padRight = textPad.right;
  const textDecoration =
    obj.textDecoration && obj.textDecoration !== 'none'
      ? obj.textDecoration
      : '';

  const rawText = obj.text || (isSelected ? 'Double-click to type...' : '');
  const displayText =
    obj.text && obj.textTransform === 'uppercase'
      ? rawText.toUpperCase()
      : obj.text && obj.textTransform === 'lowercase'
        ? rawText.toLowerCase()
        : rawText;

  const secondaryColor =
    obj.backgroundSecondaryColor ||
    (bgColor ? deriveGradientCompanionColor(bgColor) : '#c7d2fe');

  const boxShadowProps = shadow
    ? {
        shadowColor: shadow.color,
        shadowBlur: shadow.blur,
        shadowOffsetX: shadow.offsetX,
        shadowOffsetY: shadow.offsetY,
        shadowOpacity: shadow.opacity,
        shadowEnabled: true,
        shadowForStrokeEnabled: false,
      }
    : {};

  // When Text Box has no background & no border, apply shadow directly to the text glyphs!
  const textShadowProps =
    !hasBoxSurface && shadow
      ? {
          shadowColor: shadow.color,
          shadowBlur: shadow.blur,
          shadowOffsetX: shadow.offsetX,
          shadowOffsetY: shadow.offsetY,
          shadowOpacity: shadow.opacity,
          shadowEnabled: true,
        }
      : {};

  const renderBackgroundLayer = () => {
    if (!hasVisualBg) return null;

    if (bgStyle === 'image' && bgImg) {
      const crop = computeCoverCrop(bgImg.naturalWidth, bgImg.naturalHeight, w, h);
      return (
        <>
          <KonvaImage
            image={bgImg}
            width={w}
            height={h}
            crop={crop}
            cornerRadius={resolvedRadius}
            opacity={bgOpacity}
            listening={false}
            {...boxShadowProps}
          />
          <Rect
            width={w}
            height={h}
            fill={bgColor ?? '#ffffff'}
            opacity={bgColor ? 0.34 : 0.24}
            cornerRadius={resolvedRadius}
            stroke="rgba(15, 23, 42, 0.14)"
            strokeWidth={1}
            listening={false}
          />
        </>
      );
    }

    if (!bgColor) return null;

    switch (bgStyle) {
      case 'pill':
        return (
          <Rect
            width={w}
            height={h}
            fill={bgColor}
            opacity={bgOpacity}
            cornerRadius={resolvedRadius}
            listening={false}
            {...boxShadowProps}
          />
        );
      case 'outline':
        return (
          <>
            <Rect
              width={w}
              height={h}
              fill={bgColor}
              opacity={0.14 * bgOpacity}
              cornerRadius={resolvedRadius}
              listening={false}
              {...boxShadowProps}
            />
            <Rect
              width={w}
              height={h}
              stroke={bgColor}
              strokeWidth={2.5}
              opacity={bgOpacity}
              cornerRadius={resolvedRadius}
              listening={false}
            />
          </>
        );
      case 'accent-bar':
        return (
          <>
            <Rect
              width={w}
              height={h}
              fill={bgColor}
              opacity={0.22 * bgOpacity}
              cornerRadius={resolvedRadius}
              listening={false}
              {...boxShadowProps}
            />
            <Rect
              x={0}
              y={0}
              width={5}
              height={h}
              fill={bgColor}
              opacity={bgOpacity}
              cornerRadius={[resolvedRadius, 0, 0, resolvedRadius]}
              listening={false}
            />
          </>
        );
      case 'marker':
        return (
          <>
            <Rect
              x={-2}
              y={3}
              width={w + 4}
              height={Math.max(18, h - 6)}
              fill={bgColor}
              opacity={0.58 * bgOpacity}
              cornerRadius={
                obj.cornerRadius !== undefined
                  ? resolvedRadius
                  : [14, 4, 14, 4]
              }
              listening={false}
              {...boxShadowProps}
            />
            <Rect
              x={4}
              y={Math.max(8, h - 11)}
              width={Math.max(12, w - 8)}
              height={5}
              fill={bgColor}
              opacity={0.38 * bgOpacity}
              cornerRadius={4}
              listening={false}
            />
          </>
        );
      case 'gradient':
        return (
          <Rect
            width={w}
            height={h}
            fillLinearGradientStartPoint={{ x: 0, y: 0 }}
            fillLinearGradientEndPoint={{ x: w, y: h }}
            fillLinearGradientColorStops={[0, bgColor, 1, secondaryColor]}
            opacity={bgOpacity}
            cornerRadius={resolvedRadius}
            listening={false}
            {...boxShadowProps}
          />
        );
      case 'glass':
        return (
          <Rect
            width={w}
            height={h}
            fill={bgColor}
            opacity={0.44 * bgOpacity}
            stroke="rgba(255, 255, 255, 0.78)"
            strokeWidth={1.5}
            cornerRadius={resolvedRadius}
            shadowColor={shadow ? shadow.color : '#0f172a'}
            shadowBlur={shadow ? shadow.blur : 14}
            shadowOpacity={shadow ? shadow.opacity : 0.12}
            shadowOffsetX={shadow ? shadow.offsetX : 0}
            shadowOffsetY={shadow ? shadow.offsetY : 4}
            shadowForStrokeEnabled={false}
            listening={false}
          />
        );
      case 'sticker':
        return (
          <Rect
            width={w}
            height={h}
            fill={bgColor}
            opacity={bgOpacity}
            stroke="#ffffff"
            strokeWidth={4}
            cornerRadius={resolvedRadius}
            shadowColor={shadow ? shadow.color : '#0f172a'}
            shadowBlur={shadow ? shadow.blur : 12}
            shadowOpacity={shadow ? shadow.opacity : 0.18}
            shadowOffsetX={shadow ? shadow.offsetX : 0}
            shadowOffsetY={shadow ? shadow.offsetY : 4}
            shadowForStrokeEnabled={false}
            listening={false}
          />
        );
      case 'solid':
      default:
        return (
          <Rect
            width={w}
            height={h}
            fill={bgColor}
            opacity={bgOpacity}
            cornerRadius={resolvedRadius}
            listening={false}
            {...boxShadowProps}
          />
        );
    }
  };

  return (
    <>
      {renderBackgroundLayer()}
      {/* Custom Border / Stroke overlay (shared with Image Panel) */}
      {borderWidth > 0 && borderColor && (
        <Rect
          width={w}
          height={h}
          fill="transparent"
          stroke={borderColor}
          strokeWidth={borderWidth}
          dash={borderDash}
          cornerRadius={resolvedRadius}
          listening={false}
          {...(!hasVisualBg && shadow
            ? { ...boxShadowProps, shadowForStrokeEnabled: true }
            : {})}
        />
      )}
      {/* Transparent hit-rect so clicking anywhere selects/drags cleanly */}
      <Rect
        width={w}
        height={h}
        fill="transparent"
        stroke={isSelected ? 'rgba(79, 70, 229, 0.45)' : undefined}
        strokeWidth={1}
        dash={isSelected ? [4, 4] : undefined}
        cornerRadius={hasBoxSurface ? resolvedRadius : 4}
      />
      {!isEditing &&
        (() => {
          const innerW = Math.max(20, w - padLeft - padRight);
          const lineHeight = obj.lineHeight ?? 1.35;
          const letterSpacing = obj.letterSpacing ?? 0;
          const fill = obj.text ? obj.textColor : '#94a3b8';

          // Render true hanging-indent paragraphs when the text contains list items
          if (obj.text && hasAnyListLine(displayText)) {
            const { paragraphs } = computeTextParagraphLayouts({
              text: displayText,
              innerWidth: innerW,
              fontSize: obj.fontSize,
              fontFamily: obj.fontFamily,
              fontWeight: obj.fontWeight,
              fontStyle: obj.fontStyle,
              lineHeight,
              letterSpacing,
              baseX: padLeft,
              baseY: padY,
            });
            return (
              <>
                {paragraphs.map((p, idx) =>
                  p.isList ? (
                    <React.Fragment key={idx}>
                      <Text
                        x={p.markerX}
                        y={p.y}
                        text={p.marker ?? ''}
                        fontFamily={obj.fontFamily}
                        fontSize={obj.fontSize}
                        fontStyle={fontStyle}
                        fill={fill}
                        opacity={0.85}
                        lineHeight={lineHeight}
                        listening={false}
                      />
                      <Text
                        x={p.textX}
                        y={p.y}
                        width={p.textWidth}
                        text={p.text}
                        fontFamily={obj.fontFamily}
                        fontSize={obj.fontSize}
                        fontStyle={fontStyle}
                        textDecoration={textDecoration}
                        letterSpacing={letterSpacing}
                        fill={fill}
                        align={obj.textAlign}
                        lineHeight={lineHeight}
                        wrap="word"
                        listening={false}
                        {...textShadowProps}
                      />
                    </React.Fragment>
                  ) : (
                    <Text
                      key={idx}
                      x={p.textX}
                      y={p.y}
                      width={p.textWidth}
                      text={p.text}
                      fontFamily={obj.fontFamily}
                      fontSize={obj.fontSize}
                      fontStyle={fontStyle}
                      textDecoration={textDecoration}
                      letterSpacing={letterSpacing}
                      fill={fill}
                      align={obj.textAlign}
                      lineHeight={lineHeight}
                      wrap="word"
                      listening={false}
                      {...textShadowProps}
                    />
                  )
                )}
              </>
            );
          }

          return (
            <Text
              x={padLeft}
              y={padY}
              width={innerW}
              text={displayText}
              fontFamily={obj.fontFamily}
              fontSize={obj.fontSize}
              fontStyle={fontStyle}
              textDecoration={textDecoration}
              letterSpacing={letterSpacing}
              fill={fill}
              align={obj.textAlign}
              lineHeight={lineHeight}
              wrap="word"
              listening={false}
              {...textShadowProps}
            />
          );
        })()}
    </>
  );
};

const ShapeContent: React.FC<{ obj: ShapeObject; isEditing: boolean }> = ({
  obj,
  isEditing,
}) => {
  const fill = obj.fill === 'transparent' ? undefined : obj.fill;
  const stroke = obj.strokeWidth > 0 ? obj.stroke : undefined;
  const w = Math.max(8, obj.width);
  const h = Math.max(4, obj.height);

  const renderGeometry = () => {
    switch (obj.shapeKind) {
      case 'rectangle':
        return (
          <Rect
            width={w}
            height={h}
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
          />
        );
      case 'rounded-rectangle':
        return (
          <Rect
            width={w}
            height={h}
            cornerRadius={obj.cornerRadius ?? 14}
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
          />
        );
      case 'circle': {
        const radius = Math.min(w, h) / 2;
        return (
          <Ellipse
            x={w / 2}
            y={h / 2}
            radiusX={radius}
            radiusY={radius}
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
          />
        );
      }
      case 'ellipse':
        return (
          <Ellipse
            x={w / 2}
            y={h / 2}
            radiusX={w / 2}
            radiusY={h / 2}
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
          />
        );
      case 'triangle':
        return (
          <Line
            points={[w / 2, 0, w, h, 0, h]}
            closed
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
            lineJoin="round"
          />
        );
      case 'diamond':
        return (
          <Line
            points={[w / 2, 0, w, h / 2, w / 2, h, 0, h / 2]}
            closed
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
            lineJoin="round"
          />
        );
      case 'polygon': {
        const sides = Math.max(5, Math.min(10, obj.sides ?? 6));
        const radius = Math.min(w, h) / 2;
        return (
          <RegularPolygon
            x={w / 2}
            y={h / 2}
            sides={sides}
            radius={radius}
            scaleX={w / (radius * 2 || 1)}
            scaleY={h / (radius * 2 || 1)}
            fill={fill}
            stroke={stroke}
            strokeWidth={obj.strokeWidth}
            lineJoin="round"
          />
        );
      }
      case 'line':
        return (
          <Line
            points={[0, h / 2, w, h / 2]}
            stroke={obj.stroke}
            strokeWidth={Math.max(2, obj.strokeWidth)}
            lineCap="round"
            hitStrokeWidth={18}
          />
        );
      case 'arrow':
        return (
          <Arrow
            points={[0, h / 2, w, h / 2]}
            stroke={obj.stroke}
            fill={obj.stroke}
            strokeWidth={Math.max(2, obj.strokeWidth)}
            pointerLength={12}
            pointerWidth={10}
            lineCap="round"
            hitStrokeWidth={18}
          />
        );
    }
  };

  const isClosed = obj.shapeKind !== 'line' && obj.shapeKind !== 'arrow';

  return (
    <>
      {renderGeometry()}
      {isClosed && !isEditing && obj.text && (
        <Text
          x={12}
          y={10}
          width={Math.max(20, w - 24)}
          height={Math.max(20, h - 20)}
          text={obj.text}
          fontFamily="Inter, sans-serif"
          fontSize={obj.fontSize ?? 14}
          fontStyle="500"
          fill={obj.textColor ?? '#0f172a'}
          align={obj.textAlign ?? 'center'}
          verticalAlign="middle"
          lineHeight={1.35}
          wrap="word"
          listening={false}
        />
      )}
    </>
  );
};

const FreehandContent: React.FC<{ obj: FreehandObject }> = ({ obj }) => {
  const isVariableBrush = obj.mode === 'calligraphy' || Boolean(obj.tapered);
  const isHighlighter = obj.mode === 'highlighter';
  const isMarker = obj.mode === 'marker';
  const isNeon = obj.mode === 'neon';
  const effectiveDashStyle =
    obj.mode === 'dashed'
      ? obj.strokeStyle && obj.strokeStyle !== 'solid'
        ? obj.strokeStyle
        : 'dashed'
      : obj.strokeStyle;
  const dashPattern =
    effectiveDashStyle && effectiveDashStyle !== 'solid'
      ? resolveBorderDash(effectiveDashStyle, obj.strokeWidth)
      : undefined;

  const outline = isVariableBrush
    ? obj.outlinePoints && obj.outlinePoints.length >= 6
      ? obj.outlinePoints
      : buildVariableStrokeOutline(
          obj.points,
          obj.strokeWidth,
          obj.mode === 'calligraphy' ? 'calligraphy' : 'tapered'
        )
    : null;

  const arrowPts = obj.endArrow
    ? computeFreehandArrowhead(obj.points, obj.strokeWidth)
    : null;

  return (
    <>
      {outline && outline.length >= 6 ? (
        <>
          <Line
            points={outline}
            closed
            fill={obj.stroke}
            opacity={isHighlighter ? 0.38 : isMarker ? 0.86 : 1}
            shadowEnabled={isNeon}
            shadowColor={isNeon ? obj.glowColor || obj.stroke : undefined}
            shadowBlur={isNeon ? Math.max(14, obj.strokeWidth * 3) : 0}
            shadowOpacity={isNeon ? 0.92 : 0}
            perfectDrawEnabled={false}
          />
          {/* Generous invisible hit-stroke along centerline for easy selection & eraser */}
          <Line
            points={obj.points}
            stroke="transparent"
            strokeWidth={Math.max(14, obj.strokeWidth + 8)}
            lineCap="round"
            lineJoin="round"
          />
        </>
      ) : isNeon ? (
        <>
          <Line
            points={obj.points}
            stroke={obj.glowColor || obj.stroke}
            strokeWidth={obj.strokeWidth + 4}
            dash={dashPattern}
            lineCap="round"
            lineJoin="round"
            tension={0.18}
            shadowEnabled
            shadowColor={obj.glowColor || obj.stroke}
            shadowBlur={Math.max(16, obj.strokeWidth * 3.2)}
            shadowOpacity={0.95}
            hitStrokeWidth={Math.max(16, obj.strokeWidth + 10)}
            perfectDrawEnabled={false}
          />
          <Line
            points={obj.points}
            stroke="#ffffff"
            strokeWidth={Math.max(1.25, obj.strokeWidth * 0.42)}
            dash={dashPattern}
            lineCap="round"
            lineJoin="round"
            tension={0.18}
            opacity={0.95}
            listening={false}
            perfectDrawEnabled={false}
          />
        </>
      ) : (
        <Line
          points={obj.points}
          stroke={obj.stroke}
          strokeWidth={isMarker ? Math.max(4, obj.strokeWidth * 1.25) : obj.strokeWidth}
          dash={dashPattern}
          lineCap={isHighlighter ? 'butt' : 'round'}
          lineJoin="round"
          tension={0.18}
          opacity={isHighlighter ? 0.38 : isMarker ? 0.86 : 1}
          hitStrokeWidth={Math.max(14, obj.strokeWidth + 8)}
          perfectDrawEnabled={false}
        />
      )}
      {arrowPts && (
        <Line
          points={arrowPts}
          stroke={isNeon ? '#ffffff' : obj.stroke}
          strokeWidth={Math.max(2, obj.strokeWidth * 0.88)}
          lineCap="round"
          lineJoin="round"
          shadowEnabled={isNeon}
          shadowColor={isNeon ? obj.glowColor || obj.stroke : undefined}
          shadowBlur={isNeon ? 14 : 0}
          shadowOpacity={isNeon ? 0.95 : 0}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
    </>
  );
};

const ImageContent: React.FC<{ obj: ImageObject; isCropping?: boolean }> = ({
  obj,
  isCropping = false,
}) => {
  const isAnimated =
    Boolean(obj.isAnimated) ||
    obj.stickerKind === 'gif' ||
    isAnimatedImageUrl(obj.src);
  const img = useLoadedImage(isAnimated ? null : obj.src);
  const metrics = resolveImageFrameMetrics(obj, deriveGradientCompanionColor);
  const shadow = resolveShadowConfig(obj, metrics.bgColor || '#6366f1');
  const borderDash =
    metrics.borderWidth > 0
      ? resolveBorderDash(metrics.borderStyle, metrics.borderWidth)
      : undefined;

  // While Crop Studio is active for this image, ImageCropOverlay paints the live
  // uncropped ghost backdrop + clipped crop window so avoid double-rendering here.
  if (isCropping) {
    return null;
  }

  // Live animated GIFs/stickers are painted by AnimatedMediaOverlay (including full frame/border/shadow);
  // Konva retains a crisp hit-target Rect for drag/transform/selection/connectors.
  if (isAnimated) {
    return (
      <Rect
        width={obj.width}
        height={obj.height}
        fill="transparent"
        cornerRadius={metrics.outerRadius}
      />
    );
  }

  const w = obj.width;
  const h = obj.height;
  const cropShape = obj.cropShape ?? 'rect';
  const hasPolygonOrCircleMask =
    cropShape === 'circle' || cropShape === 'diamond' || cropShape === 'hexagon';
  const effectiveOuterRadius =
    cropShape === 'rounded'
      ? Math.max(metrics.outerRadius, Math.round(Math.min(w, h) * 0.14))
      : metrics.outerRadius;
  const effectiveInnerRadius =
    cropShape === 'rounded'
      ? Math.max(
          metrics.innerRadius,
          Math.round(Math.min(metrics.innerW, metrics.innerH) * 0.14)
        )
      : metrics.innerRadius;
  const shadowKonvaProps = shadow
    ? {
        shadowColor: shadow.color,
        shadowBlur: shadow.blur,
        shadowOffsetX: shadow.offsetX,
        shadowOffsetY: shadow.offsetY,
        shadowOpacity: shadow.opacity,
        shadowEnabled: true,
        shadowForStrokeEnabled: false,
      }
    : {};

  const renderFrameBackdrop = () => {
    if (!metrics.hasBackdrop || !metrics.bgColor) return null;

    if (metrics.frameStyle === 'gradient' && metrics.secondaryColor) {
      return (
        <Rect
          width={w}
          height={h}
          fillLinearGradientStartPoint={{ x: 0, y: 0 }}
          fillLinearGradientEndPoint={{ x: w, y: h }}
          fillLinearGradientColorStops={[0, metrics.bgColor, 1, metrics.secondaryColor]}
          opacity={metrics.bgOpacity}
          cornerRadius={metrics.outerRadius}
          listening={false}
          {...shadowKonvaProps}
        />
      );
    }

    if (metrics.frameStyle === 'outline') {
      return (
        <>
          <Rect
            width={w}
            height={h}
            fill={metrics.bgColor}
            opacity={0.16 * metrics.bgOpacity}
            cornerRadius={metrics.outerRadius}
            listening={false}
            {...shadowKonvaProps}
          />
          <Rect
            width={w}
            height={h}
            stroke={metrics.bgColor}
            strokeWidth={2.5}
            opacity={metrics.bgOpacity}
            cornerRadius={metrics.outerRadius}
            listening={false}
          />
        </>
      );
    }

    if (metrics.frameStyle === 'glass') {
      return (
        <Rect
          width={w}
          height={h}
          fill={metrics.bgColor}
          opacity={0.48 * metrics.bgOpacity}
          stroke="rgba(255, 255, 255, 0.82)"
          strokeWidth={1.5}
          cornerRadius={metrics.outerRadius}
          shadowColor={shadow ? shadow.color : '#0f172a'}
          shadowBlur={shadow ? shadow.blur : 16}
          shadowOpacity={shadow ? shadow.opacity : 0.14}
          shadowOffsetX={shadow ? shadow.offsetX : 0}
          shadowOffsetY={shadow ? shadow.offsetY : 6}
          shadowForStrokeEnabled={false}
          listening={false}
        />
      );
    }

    if (metrics.frameStyle === 'polaroid' || metrics.frameStyle === 'sticker') {
      return (
        <Rect
          width={w}
          height={h}
          fill={metrics.bgColor}
          opacity={metrics.bgOpacity}
          stroke={
            metrics.frameStyle === 'polaroid'
              ? 'rgba(15, 23, 42, 0.1)'
              : '#ffffff'
          }
          strokeWidth={metrics.frameStyle === 'sticker' ? 4 : 1}
          cornerRadius={metrics.outerRadius}
          shadowColor={shadow ? shadow.color : '#0f172a'}
          shadowBlur={shadow ? shadow.blur : 16}
          shadowOpacity={shadow ? shadow.opacity : 0.18}
          shadowOffsetX={shadow ? shadow.offsetX : 0}
          shadowOffsetY={shadow ? shadow.offsetY : 6}
          shadowForStrokeEnabled={false}
          listening={false}
        />
      );
    }

    return (
      <Rect
        width={w}
        height={h}
        fill={metrics.bgColor}
        opacity={metrics.bgOpacity}
        cornerRadius={metrics.outerRadius}
        listening={false}
        {...shadowKonvaProps}
      />
    );
  };

  if (!img) {
    return (
      <>
        <Rect
          width={w}
          height={h}
          fill="#e2e8f0"
          stroke="#94a3b8"
          strokeWidth={1}
          cornerRadius={metrics.outerRadius}
        />
        <Text
          width={w}
          height={h}
          text="Loading image..."
          fontSize={12}
          fill="#475569"
          align="center"
          verticalAlign="middle"
          listening={false}
        />
      </>
    );
  }

  const imgX = obj.flipX ? metrics.innerX + metrics.innerW : metrics.innerX;
  const imgY = obj.flipY ? metrics.innerY + metrics.innerH : metrics.innerY;
  const imgScaleX = obj.flipX ? -1 : 1;
  const imgScaleY = obj.flipY ? -1 : 1;

  const renderedKonvaImg = (
    <KonvaImage
      image={img}
      x={imgX}
      y={imgY}
      width={metrics.innerW}
      height={metrics.innerH}
      scaleX={imgScaleX}
      scaleY={imgScaleY}
      crop={obj.crop}
      cornerRadius={hasPolygonOrCircleMask ? 0 : effectiveInnerRadius}
      {...(!hasPolygonOrCircleMask && !metrics.hasBackdrop && metrics.borderWidth === 0 && shadow
        ? shadowKonvaProps
        : {})}
    />
  );

  return (
    <>
      {renderFrameBackdrop()}
      {hasPolygonOrCircleMask ? (
        <>
          {!metrics.hasBackdrop && metrics.borderWidth === 0 && shadow && (
            <Shape
              sceneFunc={(ctx, shape) => {
                traceCropShapeCanvasPath(
                  ctx as unknown as CanvasRenderingContext2D,
                  cropShape,
                  metrics.innerX,
                  metrics.innerY,
                  metrics.innerW,
                  metrics.innerH,
                  0
                );
                ctx.fillStrokeShape(shape);
              }}
              fill="#ffffff"
              listening={false}
              {...shadowKonvaProps}
            />
          )}
          <Group
            clipFunc={(ctx) => {
              traceCropShapeCanvasPath(
                ctx as unknown as CanvasRenderingContext2D,
                cropShape,
                metrics.innerX,
                metrics.innerY,
                metrics.innerW,
                metrics.innerH,
                0
              );
            }}
          >
            {renderedKonvaImg}
          </Group>
        </>
      ) : (
        renderedKonvaImg
      )}
      {metrics.borderWidth > 0 && metrics.borderColor && (
        hasPolygonOrCircleMask && !metrics.hasBackdrop ? (
          <Shape
            sceneFunc={(ctx, shape) => {
              traceCropShapeCanvasPath(
                ctx as unknown as CanvasRenderingContext2D,
                cropShape,
                metrics.innerX,
                metrics.innerY,
                metrics.innerW,
                metrics.innerH,
                0
              );
              ctx.fillStrokeShape(shape);
            }}
            fill="transparent"
            stroke={metrics.borderColor}
            strokeWidth={metrics.borderWidth}
            dash={borderDash}
            listening={false}
            {...(shadow
              ? { ...shadowKonvaProps, shadowForStrokeEnabled: true }
              : {})}
          />
        ) : (
          <Rect
            width={w}
            height={h}
            fill="transparent"
            stroke={metrics.borderColor}
            strokeWidth={metrics.borderWidth}
            dash={borderDash}
            cornerRadius={effectiveOuterRadius}
            listening={false}
            {...(!metrics.hasBackdrop && shadow
              ? { ...shadowKonvaProps, shadowForStrokeEnabled: true }
              : {})}
          />
        )
      )}
    </>
  );
};

const FrameContent: React.FC<{
  obj: FrameObject;
  isSelected: boolean;
  isEditing: boolean;
  lowDetail: boolean;
}> = ({ obj, isSelected, isEditing, lowDetail }) => {
  const titleLabel = obj.title || 'Frame';
  const badgeWidth = Math.min(
    Math.max(88, titleLabel.length * 7.8 + 22),
    Math.max(120, obj.width)
  );
  return (
    <>
      {/* Frame artboard surface */}
      <Rect
        width={obj.width}
        height={obj.height}
        fill={obj.fill}
        stroke={isSelected ? '#4f46e5' : obj.stroke}
        strokeWidth={isSelected ? 2 : 1.5}
        cornerRadius={12}
        shadowEnabled={!lowDetail}
        shadowColor="#0f172a"
        shadowBlur={18}
        shadowOpacity={0.07}
        shadowOffsetY={4}
        shadowForStrokeEnabled={false}
        perfectDrawEnabled={false}
      />
      {/* Top-left frame header badge */}
      {!isEditing && (
        <>
          <Rect
            x={0}
            y={-30}
            width={badgeWidth}
            height={24}
            fill={isSelected ? '#4f46e5' : '#e2e8f0'}
            cornerRadius={[8, 8, 2, 2]}
            perfectDrawEnabled={false}
          />
          <Text
            x={10}
            y={-25}
            width={badgeWidth - 20}
            height={18}
            text={titleLabel}
            fontFamily="Inter, sans-serif"
            fontSize={12}
            fontStyle="bold"
            fill={isSelected ? '#ffffff' : '#334155'}
            ellipsis
            wrap="none"
            perfectDrawEnabled={false}
            listening={false}
          />
        </>
      )}
    </>
  );
};

const FORMAT_ACCENTS: Record<InteractiveFormatObject['type'], string> = {
  doc: '#4f46e5',
  table: '#10b981',
  kanban: '#0ea5e9',
  timeline: '#8b5cf6',
  matrix: '#f59e0b',
  prototype: '#ec4899',
  engage: '#d946ef',
  talktrack: '#06b6d4',
  flow_node: '#4f46e5',
  browser: '#0ea5e9',
  video: '#f43f5e',
  desktop_app: '#8b5cf6',
};

const FormatBackingContent: React.FC<{
  obj: InteractiveFormatObject;
  isSelected: boolean;
  overlayActive: boolean;
}> = ({ obj, isSelected, overlayActive }) => {
  // When InteractiveFormatsOverlay renders the live interactive DOM widget on top
  // (viewport.scale >= 0.15), keep Konva strictly transparent so no opaque ghost card
  // can ever bleed behind dark-mode widgets or during header drags, while retaining
  // a crisp hit-target Rect for marquee select, multi-drag, and magnetic connectors.
  if (overlayActive) {
    return (
      <Rect
        width={obj.width}
        height={obj.height}
        fill="transparent"
        cornerRadius={14}
        perfectDrawEnabled={false}
      />
    );
  }

  const accent =
    obj.type === 'doc' ? obj.accentColor || FORMAT_ACCENTS.doc : FORMAT_ACCENTS[obj.type];
  return (
    <>
      <Rect
        width={obj.width}
        height={obj.height}
        fill="#ffffff"
        stroke={isSelected ? '#4f46e5' : '#cbd5e1'}
        strokeWidth={isSelected ? 2 : 1.25}
        cornerRadius={14}
        perfectDrawEnabled={false}
      />
      <Rect
        x={0}
        y={0}
        width={obj.width}
        height={6}
        fill={accent}
        cornerRadius={[14, 14, 0, 0]}
        perfectDrawEnabled={false}
        listening={false}
      />
      <Text
        x={16}
        y={20}
        width={Math.max(40, obj.width - 32)}
        height={24}
        text={obj.title}
        fontFamily="Inter, sans-serif"
        fontSize={16}
        fontStyle="bold"
        fill="#0f172a"
        ellipsis
        wrap="none"
        perfectDrawEnabled={false}
        listening={false}
      />
      <Text
        x={16}
        y={50}
        width={Math.max(40, obj.width - 32)}
        height={20}
        text={obj.type.toUpperCase()}
        fontFamily="Inter, sans-serif"
        fontSize={11}
        fontStyle="bold"
        fill={accent}
        perfectDrawEnabled={false}
        listening={false}
      />
    </>
  );
};

export const BoardObjectNode: React.FC<BoardObjectNodeProps> = React.memo(
  ({
    object,
    isSelected,
    isEditing,
    isCropping = false,
    formatOverlayActive = false,
    canDrag,
    lowDetail = false,
    registerNodeRef,
    onSelect,
    onStartEdit,
    onDragStartObj,
    onDragMoveObj,
    onDragEndObj,
    onTransformEndObj,
    onContextMenuObj,
    onHoverChange,
  }) => {
    if (object.type === 'connector') {
      return null;
    }

    const canEditText =
      object.type === 'sticky' ||
      object.type === 'text' ||
      object.type === 'frame' ||
      object.type === 'image' ||
      (object.type === 'shape' &&
        object.shapeKind !== 'line' &&
        object.shapeKind !== 'arrow');

    return (
      <Group
        ref={(node) => registerNodeRef(object.id, node)}
        id={object.id}
        name="board-object"
        x={object.x}
        y={object.y}
        width={object.width}
        height={object.height}
        scaleX={1}
        scaleY={1}
        rotation={object.rotation}
        opacity={object.opacity}
        draggable={canDrag && !object.locked && !isEditing}
        onMouseEnter={() => onHoverChange?.(object.id)}
        onMouseLeave={() => onHoverChange?.(null)}
        onMouseDown={(e) => {
          if (e.evt.button !== 0) return;
          if (!canDrag) return;
          e.cancelBubble = true;
          const additive = e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey;
          if (!isSelected || additive) {
            onSelect(object.id, additive);
          }
        }}
        onDblClick={(e) => {
          if (!canEditText || object.locked) return;
          e.cancelBubble = true;
          onStartEdit(object.id);
        }}
        onContextMenu={(e) => {
          e.evt.preventDefault();
          e.cancelBubble = true;
          if (!isSelected) {
            onSelect(object.id, false);
          }
          onContextMenuObj(object.id, e.evt);
        }}
        onDragStart={(e) => {
          e.cancelBubble = true;
          onDragStartObj(object.id);
        }}
        onDragMove={(e) => {
          e.cancelBubble = true;
          onDragMoveObj(object.id, e.target.x(), e.target.y());
        }}
        onDragEnd={(e) => {
          e.cancelBubble = true;
          onDragEndObj(object.id, e.target.x(), e.target.y());
        }}
        onTransformEnd={(e) => {
          e.cancelBubble = true;
          onTransformEndObj(object.id, e.target);
        }}
      >
        {object.type === 'sticky' && (
          <StickyContent
            obj={object}
            isEditing={isEditing}
            lowDetail={lowDetail}
          />
        )}
        {object.type === 'text' && (
          <TextContent
            obj={object}
            isSelected={isSelected}
            isEditing={isEditing}
          />
        )}
        {object.type === 'shape' && (
          <ShapeContent obj={object} isEditing={isEditing} />
        )}
        {object.type === 'freehand' && <FreehandContent obj={object} />}
        {object.type === 'image' && (
          <ImageContent obj={object} isCropping={isCropping} />
        )}
        {object.type === 'frame' && (
          <FrameContent
            obj={object}
            isSelected={isSelected}
            isEditing={isEditing}
            lowDetail={lowDetail}
          />
        )}
        {isInteractiveFormatObject(object) && (
          <FormatBackingContent
            obj={object}
            isSelected={isSelected}
            overlayActive={formatOverlayActive}
          />
        )}

        {/* Subtle group & lock badges when selected */}
        {isSelected && object.locked && (
          <Rect
            width={object.width}
            height={object.height}
            stroke="#f59e0b"
            strokeWidth={1.5}
            dash={[5, 4]}
            cornerRadius={4}
            listening={false}
          />
        )}
      </Group>
    );
  }
);

BoardObjectNode.displayName = 'BoardObjectNode';
