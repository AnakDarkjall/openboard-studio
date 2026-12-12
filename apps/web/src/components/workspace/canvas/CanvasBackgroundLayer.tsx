import type {
  CanvasBackgroundConfig,
  ViewportState,
} from '@openboard/shared';
import React from 'react';
import { BACKGROUND_PRESETS } from '../../../utils/backgroundProcessor';

interface CanvasBackgroundLayerProps {
  background?: CanvasBackgroundConfig;
  fallbackColor: string;
  isDark: boolean;
  viewport: ViewportState;
}

const FOCAL_POS: Record<CanvasBackgroundConfig['focalPoint'], string> = {
  top: 'center 18%',
  center: 'center center',
  bottom: 'center 82%',
};

export const CanvasBackgroundLayer: React.FC<CanvasBackgroundLayerProps> = React.memo(
  ({ background, fallbackColor, isDark, viewport }) => {
    if (!background || background.kind === 'surface') {
      return (
        <div
          aria-hidden="true"
          data-testid="canvas-background-layer"
          data-bg-kind="surface"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: fallbackColor }}
        />
      );
    }

    if (background.kind === 'solid') {
      return (
        <div
          aria-hidden="true"
          data-testid="canvas-background-layer"
          data-bg-kind="solid"
          className="pointer-events-none absolute inset-0 transition-colors duration-200"
          style={{
            backgroundColor: background.color || fallbackColor,
            opacity: background.opacity ?? 1,
          }}
        />
      );
    }

    if (background.kind === 'preset' || background.kind === 'gradient') {
      const preset = background.presetId
        ? BACKGROUND_PRESETS.find((p) => p.id === background.presetId)
        : undefined;
      const baseColor = preset?.baseColor || background.color || fallbackColor;
      const bgImage = preset?.backgroundCss || background.gradient;
      const isTiledTexture = Boolean(preset?.tileSizePx);
      const scaledTile = isTiledTexture
        ? Math.max(24, Math.round((preset!.tileSizePx ?? 96) * viewport.scale))
        : undefined;

      return (
        <div
          aria-hidden="true"
          data-testid="canvas-background-layer"
          data-bg-kind={background.kind}
          data-bg-preset={background.presetId ?? ''}
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ backgroundColor: baseColor }}
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: bgImage,
              backgroundRepeat: isTiledTexture ? 'repeat' : 'no-repeat',
              backgroundSize: isTiledTexture
                ? `${scaledTile}px ${scaledTile}px`
                : 'cover',
              backgroundPosition: isTiledTexture
                ? `${Math.round(viewport.x)}px ${Math.round(viewport.y)}px`
                : 'center',
              opacity: background.opacity ?? 1,
            }}
          />
        </div>
      );
    }

    // Custom Uploaded Photo with Smart Fit & Readability Rules
    const imgSrc = background.imageSrc;
    if (!imgSrc) {
      return (
        <div
          aria-hidden="true"
          data-testid="canvas-background-layer"
          data-bg-kind="surface"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: fallbackColor }}
        />
      );
    }

    const blurPx = Math.max(0, Math.min(20, background.blurPx ?? 4));
    const saturation = Math.max(0, Math.min(120, background.saturation ?? 75));
    const opacity = Math.max(0.15, Math.min(1, background.opacity ?? 0.92));
    const veilOpacity = Math.max(0, Math.min(0.85, background.veilOpacity ?? 0.52));
    const filterStr = `blur(${blurPx}px) saturate(${saturation}%)`;
    // Slight overscan hides soft transparent edges created by CSS blur()
    const blurOverscan = 1 + blurPx * 0.012;
    const dominantBg =
      background.color || background.imageMeta?.dominantColor || fallbackColor;

    const veilColor =
      background.veilMode === 'none'
        ? null
        : background.veilMode === 'dark' ||
            (background.veilMode === 'auto' && isDark)
          ? `rgba(11, 17, 32, ${veilOpacity})`
          : `rgba(248, 250, 252, ${veilOpacity})`;

    return (
      <div
        aria-hidden="true"
        data-testid="canvas-background-layer"
        data-bg-kind="image"
        data-bg-fit={background.fitMode}
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ backgroundColor: dominantBg }}
      >
        {background.fitMode === 'smart-cover' && (
          <img
            src={imgSrc}
            alt=""
            className="h-full w-full object-cover transition-[filter,opacity] duration-150"
            style={{
              objectPosition: FOCAL_POS[background.focalPoint ?? 'center'],
              filter: filterStr,
              opacity,
              transform: `scale(${blurOverscan.toFixed(3)})`,
            }}
          />
        )}

        {background.fitMode === 'ambient-contain' && (
          <>
            {/* Ambient blurred glow backdrop eliminates awkward side bars on portrait/random photos */}
            <img
              src={imgSrc}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              style={{
                filter: `blur(${Math.max(18, blurPx + 14)}px) saturate(${Math.min(115, saturation + 10)}%)`,
                opacity: opacity * 0.78,
                transform: 'scale(1.14)',
              }}
            />
            {/* Full uncropped photo centered cleanly */}
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <img
                src={imgSrc}
                alt=""
                className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl shadow-slate-900/20"
                style={{
                  filter: filterStr,
                  opacity,
                }}
              />
            </div>
          </>
        )}

        {background.fitMode === 'soft-frame' && (
          <div
            className="absolute inset-0 flex items-center justify-center p-10"
            style={{
              background: `radial-gradient(circle at 50% 45%, ${dominantBg}, ${fallbackColor})`,
            }}
          >
            <div className="relative flex max-h-[82%] max-w-[78%] items-center justify-center overflow-hidden rounded-3xl border border-white/50 bg-white/30 p-2 shadow-2xl shadow-slate-900/15 backdrop-blur-xs">
              <img
                src={imgSrc}
                alt=""
                className="max-h-[76vh] max-w-full rounded-2xl object-contain"
                style={{
                  filter: filterStr,
                  opacity,
                }}
              />
            </div>
          </div>
        )}

        {background.fitMode === 'mirror-tile' && (() => {
          const tileUrl = background.mirrorTileSrc || imgSrc;
          const tileScale = Math.max(0.5, Math.min(2, background.tileScale ?? 1));
          const tilePx = Math.max(
            140,
            Math.round(520 * tileScale * viewport.scale)
          );
          return (
            <div
              className="absolute -inset-6"
              style={{
                backgroundImage: `url("${tileUrl}")`,
                backgroundRepeat: 'repeat',
                backgroundSize: `${tilePx}px auto`,
                backgroundPosition: `${Math.round(viewport.x + 24)}px ${Math.round(viewport.y + 24)}px`,
                filter: filterStr,
                opacity,
              }}
            />
          );
        })()}

        {/* Automatic Readability Veil keeps sticky notes, text, and pen strokes crystal clear */}
        {veilColor && (
          <div
            className="absolute inset-0 transition-colors duration-150"
            style={{ backgroundColor: veilColor }}
          />
        )}
      </div>
    );
  }
);

CanvasBackgroundLayer.displayName = 'CanvasBackgroundLayer';
