import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_PRESETS,
  type Bounds,
  type Point,
  type Size,
  type ViewportState,
} from '../types/canvas';

/**
 * Clamp zoom scale strictly inside supported infinite-canvas limits.
 */
export function clampZoom(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) {
    return 1;
  }
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/**
 * Convert a screen-space pixel coordinate (relative to canvas container) to world-space.
 */
export function screenToWorld(point: Point, viewport: ViewportState): Point {
  const safeScale = clampZoom(viewport.scale);
  return {
    x: (point.x - viewport.x) / safeScale,
    y: (point.y - viewport.y) / safeScale,
  };
}

/**
 * Convert a world-space coordinate to screen-space pixels (relative to canvas container).
 */
export function worldToScreen(point: Point, viewport: ViewportState): Point {
  const safeScale = clampZoom(viewport.scale);
  return {
    x: point.x * safeScale + viewport.x,
    y: point.y * safeScale + viewport.y,
  };
}

/**
 * Compute a new viewport scaled to `nextScale` while keeping `anchorScreenPoint`
 * anchored to the exact same world coordinate (cursor-centered zoom).
 */
export function zoomAtPoint(
  viewport: ViewportState,
  anchorScreenPoint: Point,
  nextScale: number
): ViewportState {
  const clampedScale = clampZoom(nextScale);
  const worldAnchor = screenToWorld(anchorScreenPoint, viewport);
  return {
    x: anchorScreenPoint.x - worldAnchor.x * clampedScale,
    y: anchorScreenPoint.y - worldAnchor.y * clampedScale,
    scale: clampedScale,
  };
}

/**
 * Find the next preset zoom stop when clicking zoom in/out controls or shortcuts.
 */
export function getNextZoomStep(
  currentScale: number,
  direction: 'in' | 'out'
): number {
  const epsilon = 0.005;
  if (direction === 'in') {
    const next = ZOOM_PRESETS.find((preset) => preset > currentScale + epsilon);
    return next ?? MAX_ZOOM;
  }
  for (let i = ZOOM_PRESETS.length - 1; i >= 0; i -= 1) {
    const preset = ZOOM_PRESETS[i];
    if (preset !== undefined && preset < currentScale - epsilon) {
      return preset;
    }
  }
  return MIN_ZOOM;
}

/**
 * Snap a scalar world value to the nearest grid interval.
 */
export function snapValue(value: number, gridSize: number): number {
  if (!Number.isFinite(gridSize) || gridSize <= 0) {
    return value;
  }
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Snap a world point to the nearest grid intersection.
 */
export function snapPoint(point: Point, gridSize: number): Point {
  return {
    x: snapValue(point.x, gridSize),
    y: snapValue(point.y, gridSize),
  };
}

/**
 * Compute the currently visible world-space bounding rectangle.
 */
export function getVisibleWorldBounds(
  viewport: ViewportState,
  stageSize: Size
): Bounds {
  const topLeft = screenToWorld({ x: 0, y: 0 }, viewport);
  const bottomRight = screenToWorld(
    { x: Math.max(1, stageSize.width), y: Math.max(1, stageSize.height) },
    viewport
  );
  return {
    minX: topLeft.x,
    minY: topLeft.y,
    maxX: bottomRight.x,
    maxY: bottomRight.y,
  };
}

/**
 * Choose an adaptive world grid spacing so rendered grid cells stay visually clean
 * (at least ~16px apart on screen) regardless of extreme zoom out.
 */
export function computeAdaptiveGridStep(
  scale: number,
  baseGridSize: number
): number {
  const safeBase = Math.max(4, baseGridSize);
  const safeScale = clampZoom(scale);
  let step = safeBase;
  const minScreenSpacing = 16;

  while (step * safeScale < minScreenSpacing) {
    step *= 2;
    if (step > safeBase * 64) {
      break;
    }
  }
  return step;
}

/**
 * Center and scale a world bounding box neatly inside the canvas stage.
 */
export function fitBoundsToViewport(
  bounds: Bounds,
  stageSize: Size,
  padding = 80
): ViewportState {
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const availableWidth = Math.max(120, stageSize.width - padding * 2);
  const availableHeight = Math.max(120, stageSize.height - padding * 2);

  const scale = clampZoom(
    Math.min(availableWidth / width, availableHeight / height, 1.5)
  );
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    x: stageSize.width / 2 - centerX * scale,
    y: stageSize.height / 2 - centerY * scale,
    scale,
  };
}

/**
 * Center the viewport on a specific world coordinate at a given scale.
 */
export function centerViewportOnPoint(
  worldPoint: Point,
  stageSize: Size,
  scale: number
): ViewportState {
  const safeScale = clampZoom(scale);
  return {
    x: stageSize.width / 2 - worldPoint.x * safeScale,
    y: stageSize.height / 2 - worldPoint.y * safeScale,
    scale: safeScale,
  };
}

/**
 * Format scale as an integer zoom percentage string (e.g. "100%").
 */
export function formatZoomPercent(scale: number): string {
  return `${Math.round(clampZoom(scale) * 100)}%`;
}
