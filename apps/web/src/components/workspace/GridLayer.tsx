import {
  computeAdaptiveGridStep,
  getVisibleWorldBounds,
  type GridStyle,
  type Size,
  type ViewportState,
} from '@openboard/shared';
import React from 'react';
import { Layer, Shape } from 'react-konva';

interface GridLayerProps {
  viewport: ViewportState;
  stageSize: Size;
  gridStyle: GridStyle;
  gridSize: number;
  showOriginGuides: boolean;
  isDark: boolean;
  canvasSurface: 'default' | 'warm' | 'blueprint';
  hasDarkBackground?: boolean;
}

export const GridLayer: React.FC<GridLayerProps> = React.memo(
  ({
    viewport,
    stageSize,
    gridStyle,
    gridSize,
    showOriginGuides,
    isDark,
    canvasSurface,
    hasDarkBackground = false,
  }) => {
    const effectiveDark = isDark || hasDarkBackground;
    return (
      <Layer listening={false}>
        <Shape
          listening={false}
          sceneFunc={(ctx) => {
            const { width, height } = stageSize;
            const { x: ox, y: oy, scale } = viewport;

            if (gridStyle === 'none' && !showOriginGuides) {
              return;
            }

            const bounds = getVisibleWorldBounds(viewport, stageSize);
            const step = computeAdaptiveGridStep(scale, gridSize);
            const majorStep = step * 4;

            const startX = Math.floor(bounds.minX / step) * step;
            const endX = Math.ceil(bounds.maxX / step) * step;
            const startY = Math.floor(bounds.minY / step) * step;
            const endY = Math.ceil(bounds.maxY / step) * step;

            // Color tokens adapted to dark mode, custom dark presets, and surface tint
            const minorColor =
              canvasSurface === 'blueprint'
                ? effectiveDark
                  ? 'rgba(125, 211, 252, 0.16)'
                  : 'rgba(14, 116, 144, 0.14)'
                : effectiveDark
                  ? 'rgba(203, 213, 225, 0.18)'
                  : 'rgba(100, 116, 139, 0.22)';

            const majorColor =
              canvasSurface === 'blueprint'
                ? effectiveDark
                  ? 'rgba(125, 211, 252, 0.28)'
                  : 'rgba(14, 116, 144, 0.24)'
                : effectiveDark
                  ? 'rgba(226, 232, 240, 0.30)'
                  : 'rgba(100, 116, 139, 0.34)';

            if (gridStyle === 'lines') {
              ctx.save();
              ctx.lineWidth = 1;

              // Minor vertical & horizontal lines
              ctx.beginPath();
              ctx.strokeStyle = minorColor;
              for (let wx = startX; wx <= endX; wx += step) {
                if (Math.round(wx) % majorStep === 0) continue;
                const sx = Math.round(wx * scale + ox) + 0.5;
                ctx.moveTo(sx, 0);
                ctx.lineTo(sx, height);
              }
              for (let wy = startY; wy <= endY; wy += step) {
                if (Math.round(wy) % majorStep === 0) continue;
                const sy = Math.round(wy * scale + oy) + 0.5;
                ctx.moveTo(0, sy);
                ctx.lineTo(width, sy);
              }
              ctx.stroke();

              // Major lines every 4 cells
              ctx.beginPath();
              ctx.strokeStyle = majorColor;
              for (let wx = startX; wx <= endX; wx += step) {
                if (Math.round(wx) % majorStep !== 0) continue;
                const sx = Math.round(wx * scale + ox) + 0.5;
                ctx.moveTo(sx, 0);
                ctx.lineTo(sx, height);
              }
              for (let wy = startY; wy <= endY; wy += step) {
                if (Math.round(wy) % majorStep !== 0) continue;
                const sy = Math.round(wy * scale + oy) + 0.5;
                ctx.moveTo(0, sy);
                ctx.lineTo(width, sy);
              }
              ctx.stroke();
              ctx.restore();
            } else if (gridStyle === 'dots') {
              ctx.save();
              const dotRadius = Math.min(2.1, Math.max(1.0, scale * 1.15));
              const majorDotRadius = Math.min(2.8, dotRadius * 1.35);

              ctx.fillStyle = minorColor;
              ctx.beginPath();
              for (let wx = startX; wx <= endX; wx += step) {
                const sx = wx * scale + ox;
                const isMajorX = Math.round(wx) % majorStep === 0;
                for (let wy = startY; wy <= endY; wy += step) {
                  if (isMajorX && Math.round(wy) % majorStep === 0) {
                    continue;
                  }
                  const sy = wy * scale + oy;
                  ctx.moveTo(sx + dotRadius, sy);
                  ctx.arc(sx, sy, dotRadius, 0, Math.PI * 2);
                }
              }
              ctx.fill();

              ctx.fillStyle = majorColor;
              ctx.beginPath();
              for (let wx = startX; wx <= endX; wx += step) {
                if (Math.round(wx) % majorStep !== 0) continue;
                const sx = wx * scale + ox;
                for (let wy = startY; wy <= endY; wy += step) {
                  if (Math.round(wy) % majorStep !== 0) continue;
                  const sy = wy * scale + oy;
                  ctx.moveTo(sx + majorDotRadius, sy);
                  ctx.arc(sx, sy, majorDotRadius, 0, Math.PI * 2);
                }
              }
              ctx.fill();
              ctx.restore();
            } else if (gridStyle === 'cross') {
              ctx.save();
              ctx.lineWidth = 1;
              const arm = Math.min(4.5, Math.max(2.2, scale * 2.8));
              ctx.strokeStyle = majorColor;
              ctx.beginPath();
              for (let wx = startX; wx <= endX; wx += step) {
                const sx = Math.round(wx * scale + ox) + 0.5;
                for (let wy = startY; wy <= endY; wy += step) {
                  const sy = Math.round(wy * scale + oy) + 0.5;
                  ctx.moveTo(sx - arm, sy);
                  ctx.lineTo(sx + arm, sy);
                  ctx.moveTo(sx, sy - arm);
                  ctx.lineTo(sx, sy + arm);
                }
              }
              ctx.stroke();
              ctx.restore();
            } else if (gridStyle === 'isometric') {
              ctx.save();
              ctx.lineWidth = 1;
              ctx.strokeStyle = minorColor;
              const isoStep = step * 1.5;
              const dyIso = isoStep * Math.sin(Math.PI / 6); // 30 deg
              const dxIso = isoStep * Math.cos(Math.PI / 6);
              const screenDx = dxIso * scale;
              const screenDy = dyIso * scale;
              const tan30 = Math.tan(Math.PI / 6);

              if (screenDx >= 10 && screenDy >= 6) {
                ctx.beginPath();
                // Vertical isometric guide lines
                const startIsoX = Math.floor(bounds.minX / dxIso) * dxIso;
                for (let wx = startIsoX; wx <= bounds.maxX + dxIso; wx += dxIso) {
                  const sx = Math.round(wx * scale + ox) + 0.5;
                  ctx.moveTo(sx, 0);
                  ctx.lineTo(sx, height);
                }
                // +30 deg and -30 deg diagonal families
                const spanY = height + width * tan30;
                const rowStep = screenDy * 2;
                const offsetY = ((oy - ox * tan30) % rowStep + rowStep) % rowStep;
                for (let sy = offsetY - width * tan30; sy <= spanY; sy += rowStep) {
                  ctx.moveTo(0, sy);
                  ctx.lineTo(width, sy + width * tan30);
                }
                const offsetY2 = ((oy + ox * tan30) % rowStep + rowStep) % rowStep;
                for (let sy = offsetY2 - rowStep; sy <= spanY; sy += rowStep) {
                  ctx.moveTo(0, sy);
                  ctx.lineTo(width, sy - width * tan30);
                }
                ctx.stroke();
              }
              ctx.restore();
            }

            // World Origin (0, 0) subtle axis guides
            if (showOriginGuides) {
              ctx.save();
              ctx.strokeStyle = isDark
                ? 'rgba(129, 140, 248, 0.25)'
                : 'rgba(79, 70, 229, 0.22)';
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 4]);

              if (ox >= -2 && ox <= width + 2) {
                ctx.beginPath();
                ctx.moveTo(Math.round(ox) + 0.5, 0);
                ctx.lineTo(Math.round(ox) + 0.5, height);
                ctx.stroke();
              }
              if (oy >= -2 && oy <= height + 2) {
                ctx.beginPath();
                ctx.moveTo(0, Math.round(oy) + 0.5);
                ctx.lineTo(width, Math.round(oy) + 0.5);
                ctx.stroke();
              }

              // Origin crosshair dot
              if (ox >= -16 && ox <= width + 16 && oy >= -16 && oy <= height + 16) {
                ctx.setLineDash([]);
                ctx.fillStyle = isDark ? '#818cf8' : '#4f46e5';
                ctx.beginPath();
                ctx.arc(ox, oy, 3.5, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
          }}
        />
      </Layer>
    );
  }
);

GridLayer.displayName = 'GridLayer';
