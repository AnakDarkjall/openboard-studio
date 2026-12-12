import type { Point, ShapeKind } from '@openboard/shared';

export interface ResolvedDraftShape {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  dragged: boolean;
  isLineLike: boolean;
  /** Exact world start & end points for directional line/arrow rendering */
  lineStart: Point;
  lineEnd: Point;
}

/**
 * Computes Miro/Figma-accurate shape bounds & directional angle from a drag gesture.
 * - Line & Arrow follow exact 360° cursor vector (Shift snaps to 15° steps).
 * - Circle (or any shape while holding Shift) locks 1:1 aspect ratio anchored at start corner.
 * - All closed shapes anchor cleanly at the start corner in all 4 drag quadrants.
 */
export function computeDraftShapeGeometry(
  start: Point,
  current: Point,
  shapeKind: ShapeKind,
  shiftKey = false
): ResolvedDraftShape {
  const isLineLike = shapeKind === 'line' || shapeKind === 'arrow';
  const rawDx = current.x - start.x;
  const rawDy = current.y - start.y;
  const rawDist = Math.hypot(rawDx, rawDy);
  const dragged = rawDist >= 10;

  if (isLineLike) {
    if (!dragged) {
      const width = 180;
      const height = 6;
      return {
        x: Math.round(start.x - width / 2),
        y: Math.round(start.y - height / 2),
        width,
        height,
        rotation: 0,
        dragged: false,
        isLineLike: true,
        lineStart: { x: start.x - width / 2, y: start.y },
        lineEnd: { x: start.x + width / 2, y: start.y },
      };
    }

    let rad = Math.atan2(rawDy, rawDx);
    if (shiftKey) {
      const step = Math.PI / 12; // 15° snap increments
      rad = Math.round(rad / step) * step;
    }

    const length = Math.max(24, rawDist);
    const height = 6;
    const halfH = height / 2;
    const end: Point = {
      x: start.x + length * Math.cos(rad),
      y: start.y + length * Math.sin(rad),
    };
    const rotation = Math.round(((rad * 180) / Math.PI) * 10) / 10;

    // Position Konva Group top-left so rotated local (0, halfH) lands exactly on world `start`
    const x = start.x + halfH * Math.sin(rad);
    const y = start.y - halfH * Math.cos(rad);

    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      width: Math.round(length),
      height,
      rotation,
      dragged: true,
      isLineLike: true,
      lineStart: start,
      lineEnd: end,
    };
  }

  if (!dragged) {
    const isSquareDefault =
      shapeKind === 'circle' ||
      shapeKind === 'diamond' ||
      shapeKind === 'polygon';
    const width = isSquareDefault ? 136 : 176;
    const height = isSquareDefault ? 136 : 112;
    const x = Math.round(start.x - width / 2);
    const y = Math.round(start.y - height / 2);
    return {
      x,
      y,
      width,
      height,
      rotation: 0,
      dragged: false,
      isLineLike: false,
      lineStart: { x, y },
      lineEnd: { x: x + width, y: y + height },
    };
  }

  const constrainSquare = shiftKey || shapeKind === 'circle';
  let width: number;
  let height: number;

  if (constrainSquare) {
    const side = Math.max(24, Math.max(Math.abs(rawDx), Math.abs(rawDy)));
    width = side;
    height = side;
  } else {
    width = Math.max(24, Math.abs(rawDx));
    height = Math.max(24, Math.abs(rawDy));
  }

  const x = rawDx >= 0 ? start.x : start.x - width;
  const y = rawDy >= 0 ? start.y : start.y - height;

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    rotation: 0,
    dragged: true,
    isLineLike: false,
    lineStart: start,
    lineEnd: current,
  };
}
