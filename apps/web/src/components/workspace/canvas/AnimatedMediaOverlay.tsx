import {
  worldToScreen,
  type ImageObject,
  type ViewportState,
} from '@openboard/shared';
import React from 'react';
import {
  getCropShapeCssClipPath,
  sanitizeCropRect,
} from '../../../utils/imageCrop';
import {
  hexToRgba,
  resolveImageFrameMetrics,
  resolveShadowConfig,
  shadowConfigToCssBoxShadow,
  shadowConfigToCssDropShadow,
} from '../../../utils/surfaceStyle';
import { deriveGradientCompanionColor } from '../../../utils/textListHelper';

interface AnimatedMediaOverlayProps {
  images: ImageObject[];
  viewport: ViewportState;
  croppingObjectId?: string | null;
}

/**
 * World-projected live animated <img> layer for animated GIFs and animated stickers.
 * Mirrors Image Surface Decorations, non-destructive crop, geometric crop masks,
 * and horizontal/vertical flips identically to Konva static images while keeping pointer-events-none.
 */
export const AnimatedMediaOverlay: React.FC<AnimatedMediaOverlayProps> = ({
  images,
  viewport,
  croppingObjectId,
}) => {
  if (images.length === 0 || viewport.scale < 0.12) {
    return null;
  }

  return (
    <div
      data-testid="animated-media-overlay"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {images.map((obj) => {
        // Hide while Crop Studio is active on this object so the crop overlay owns the live preview
        if (croppingObjectId && obj.id === croppingObjectId) {
          return null;
        }

        const screen = worldToScreen({ x: obj.x, y: obj.y }, viewport);
        const metrics = resolveImageFrameMetrics(obj, deriveGradientCompanionColor);
        const shadow = resolveShadowConfig(obj, metrics.bgColor || '#6366f1');

        let background: string | undefined;
        let defaultBorder: string | undefined;
        let defaultShadow: string | undefined;
        let backdropFilter: string | undefined;

        if (metrics.hasBackdrop && metrics.bgColor) {
          if (metrics.frameStyle === 'gradient' && metrics.secondaryColor) {
            background = `linear-gradient(135deg, ${hexToRgba(metrics.bgColor, metrics.bgOpacity)}, ${hexToRgba(metrics.secondaryColor, metrics.bgOpacity)})`;
          } else if (metrics.frameStyle === 'outline') {
            background = hexToRgba(metrics.bgColor, 0.16 * metrics.bgOpacity);
            defaultBorder = `2.5px solid ${hexToRgba(metrics.bgColor, metrics.bgOpacity)}`;
          } else if (metrics.frameStyle === 'glass') {
            background = hexToRgba(metrics.bgColor, 0.48 * metrics.bgOpacity);
            defaultBorder = '1.5px solid rgba(255, 255, 255, 0.82)';
            defaultShadow = '0 6px 16px rgba(15, 23, 42, 0.14)';
            backdropFilter = 'blur(8px)';
          } else if (metrics.frameStyle === 'polaroid') {
            background = hexToRgba(metrics.bgColor, metrics.bgOpacity);
            defaultBorder = '1px solid rgba(15, 23, 42, 0.1)';
            defaultShadow = '0 6px 16px rgba(15, 23, 42, 0.18)';
          } else if (metrics.frameStyle === 'sticker') {
            background = hexToRgba(metrics.bgColor, metrics.bgOpacity);
            defaultBorder = '4px solid #ffffff';
            defaultShadow = '0 6px 16px rgba(15, 23, 42, 0.18)';
          } else {
            background = hexToRgba(metrics.bgColor, metrics.bgOpacity);
          }
        }

        const customBorder =
          metrics.borderWidth > 0 && metrics.borderColor
            ? `${metrics.borderWidth}px ${metrics.borderStyle} ${metrics.borderColor}`
            : undefined;

        const hasOuterCard = metrics.hasBackdrop || Boolean(customBorder);
        const resolvedBoxShadow = hasOuterCard
          ? shadowConfigToCssBoxShadow(shadow) ?? defaultShadow
          : undefined;
        const resolvedImgFilter =
          !hasOuterCard && shadow
            ? shadowConfigToCssDropShadow(shadow)
            : undefined;

        const cropShape = obj.cropShape ?? 'rect';
        const shapeClip = getCropShapeCssClipPath(cropShape);
        const innerRadius =
          cropShape === 'rounded'
            ? Math.max(
                metrics.innerRadius,
                Math.round(Math.min(metrics.innerW, metrics.innerH) * 0.14)
              )
            : metrics.innerRadius;
        const outerRadius =
          cropShape === 'rounded'
            ? Math.max(
                metrics.outerRadius,
                Math.round(Math.min(obj.width, obj.height) * 0.14)
              )
            : metrics.outerRadius;

        const natW = Math.max(1, obj.naturalWidth || Math.round(obj.width));
        const natH = Math.max(1, obj.naturalHeight || Math.round(obj.height));
        const activeCrop = obj.crop
          ? sanitizeCropRect(obj.crop, natW, natH)
          : null;
        const flipTransform =
          obj.flipX || obj.flipY
            ? `scale(${obj.flipX ? -1 : 1}, ${obj.flipY ? -1 : 1})`
            : undefined;

        return (
          <div
            key={obj.id}
            data-testid="animated-canvas-gif-wrapper"
            data-object-id={obj.id}
            style={{
              position: 'absolute',
              left: screen.x,
              top: screen.y,
              width: obj.width,
              height: obj.height,
              opacity: obj.opacity,
              transformOrigin: 'top left',
              transform: `scale(${viewport.scale}) rotate(${obj.rotation}deg)`,
              boxSizing: 'border-box',
              paddingTop: metrics.padTop,
              paddingRight: metrics.padRight,
              paddingBottom: metrics.padBottom,
              paddingLeft: metrics.padLeft,
              borderRadius: outerRadius,
              background,
              border: customBorder ?? defaultBorder,
              boxShadow: resolvedBoxShadow,
              backdropFilter,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
                borderRadius: shapeClip ? 0 : innerRadius,
                clipPath: shapeClip,
                filter: resolvedImgFilter,
                transform: flipTransform,
              }}
            >
              {activeCrop ? (
                <img
                  src={obj.src}
                  alt={obj.alt}
                  draggable={false}
                  data-testid="animated-canvas-gif"
                  data-object-id={obj.id}
                  style={{
                    position: 'absolute',
                    left: `${-(activeCrop.x / activeCrop.width) * 100}%`,
                    top: `${-(activeCrop.y / activeCrop.height) * 100}%`,
                    width: `${(natW / activeCrop.width) * 100}%`,
                    height: `${(natH / activeCrop.height) * 100}%`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    objectFit: 'fill',
                  }}
                />
              ) : (
                <img
                  src={obj.src}
                  alt={obj.alt}
                  draggable={false}
                  data-testid="animated-canvas-gif"
                  data-object-id={obj.id}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit:
                      obj.cornerRadius !== undefined ||
                      metrics.hasBackdrop ||
                      Boolean(shapeClip)
                        ? 'cover'
                        : 'contain',
                  }}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
