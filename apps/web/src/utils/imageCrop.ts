import type { ImageCropShape, ImageObject } from '@openboard/shared';
import { resolveImageFrameMetrics } from './surfaceStyle';
import { deriveGradientCompanionColor } from './textListHelper';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropDragHandle =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'nw'
  | 'ne'
  | 'se'
  | 'sw';

export type CropAspectPresetId =
  | 'free'
  | 'original'
  | '1:1'
  | '4:3'
  | '16:9'
  | '9:16'
  | '4:5';

export interface CropAspectPreset {
  id: CropAspectPresetId;
  label: string;
  /** width / height ratio, or null for free / dynamic original */
  ratio: number | null;
}

export const CROP_ASPECT_PRESETS: CropAspectPreset[] = [
  { id: 'free', label: 'Bebas', ratio: null },
  { id: 'original', label: 'Asli', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
];

export interface CropShapeOption {
  id: ImageCropShape;
  label: string;
}

export const CROP_SHAPE_OPTIONS: CropShapeOption[] = [
  { id: 'rect', label: 'Kotak' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Bulat' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
];

export interface CropSessionLayout {
  naturalWidth: number;
  naturalHeight: number;
  /** Current crop in source (unflipped) natural pixel coordinates */
  initialSourceCrop: CropRect;
  /** Current crop in visual (respecting initial flipX/flipY) natural pixel coordinates */
  initialVisualCrop: CropRect;
  /** Uniform display scale (canvas world px per natural image px) */
  scale: number;
  /** Full uncropped original image footprint in the object's local coordinate system */
  fullLocalRect: { x: number; y: number; width: number; height: number };
  /** True when the current object box did not match its crop's natural aspect ratio */
  wasDistorted: boolean;
  /** Minimum crop side in natural pixels so canvas width/height stays crisp & usable */
  minCropSideNat: number;
}

export interface CropApplyExtras {
  cropShape?: ImageCropShape;
  flipX?: boolean;
  flipY?: boolean;
  /** Extra rotation delta in degrees (e.g. 90, 180, 270) applied around cropped center */
  extraRotation?: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizeCropRect(
  crop: CropRect | undefined,
  naturalWidth: number,
  naturalHeight: number
): CropRect {
  const natW = Math.max(1, Math.round(naturalWidth));
  const natH = Math.max(1, Math.round(naturalHeight));
  if (!crop) {
    return { x: 0, y: 0, width: natW, height: natH };
  }
  const x = clamp(crop.x, 0, Math.max(0, natW - 1));
  const y = clamp(crop.y, 0, Math.max(0, natH - 1));
  const width = clamp(crop.width, 1, Math.max(1, natW - x));
  const height = clamp(crop.height, 1, Math.max(1, natH - y));
  return { x, y, width, height };
}

export function isFullImageCrop(
  crop: CropRect,
  naturalWidth: number,
  naturalHeight: number
): boolean {
  const tolX = Math.max(1.5, naturalWidth * 0.002);
  const tolY = Math.max(1.5, naturalHeight * 0.002);
  return (
    crop.x <= tolX &&
    crop.y <= tolY &&
    crop.width >= naturalWidth - tolX * 2 &&
    crop.height >= naturalHeight - tolY * 2
  );
}

/**
 * Self-inverse mapping between visual (post-flip) crop coordinates and unflipped
 * source natural pixel coordinates used by Konva, CSS, and SVG renderers.
 */
export function flipCropCoordinates(
  rect: CropRect,
  naturalWidth: number,
  naturalHeight: number,
  flipX: boolean,
  flipY: boolean
): CropRect {
  return {
    x: flipX ? Math.max(0, naturalWidth - (rect.x + rect.width)) : rect.x,
    y: flipY ? Math.max(0, naturalHeight - (rect.y + rect.height)) : rect.y,
    width: rect.width,
    height: rect.height,
  };
}

export function isImageAspectDistorted(image: ImageObject): boolean {
  const natW = Math.max(1, image.naturalWidth || Math.round(image.width));
  const natH = Math.max(1, image.naturalHeight || Math.round(image.height));
  const metrics = resolveImageFrameMetrics(image, deriveGradientCompanionColor);
  const activeCrop = sanitizeCropRect(image.crop, natW, natH);
  const scaleX = metrics.innerW / activeCrop.width;
  const scaleY = metrics.innerH / activeCrop.height;
  const maxScale = Math.max(scaleX, scaleY);
  const minScale = Math.min(scaleX, scaleY);
  return maxScale > 0 && (maxScale - minScale) / maxScale > 0.03;
}

/**
 * Resolves the exact uniform display scale and full-original-image world footprint
 * for an interactive non-destructive crop session.
 */
export function resolveCropSessionLayout(image: ImageObject): CropSessionLayout {
  const natW = Math.max(1, image.naturalWidth || Math.round(image.width));
  const natH = Math.max(1, image.naturalHeight || Math.round(image.height));
  const metrics = resolveImageFrameMetrics(image, deriveGradientCompanionColor);

  const initialSourceCrop = sanitizeCropRect(image.crop, natW, natH);
  const initialVisualCrop = flipCropCoordinates(
    initialSourceCrop,
    natW,
    natH,
    Boolean(image.flipX),
    Boolean(image.flipY)
  );

  const scaleX = metrics.innerW / initialSourceCrop.width;
  const scaleY = metrics.innerH / initialSourceCrop.height;
  const maxScale = Math.max(scaleX, scaleY);
  const minScale = Math.min(scaleX, scaleY);
  const wasDistorted = maxScale > 0 && (maxScale - minScale) / maxScale > 0.03;

  // Use a single uniform scale so the crop result NEVER stretches ("lonjong").
  // For healthy undistorted images, scaleX === scaleY so the box lines up 1:1.
  // For previously distorted images, min(scaleX, scaleY) auto-heals to true natural
  // proportions while keeping the crop centered neatly inside the existing frame.
  const scale = Math.max(
    0.005,
    wasDistorted ? minScale : (scaleX + scaleY) / 2
  );

  const cropDrawW = initialVisualCrop.width * scale;
  const cropDrawH = initialVisualCrop.height * scale;
  const cropLocalX = metrics.innerX + (metrics.innerW - cropDrawW) / 2;
  const cropLocalY = metrics.innerY + (metrics.innerH - cropDrawH) / 2;

  const fullLocalRect = {
    x: cropLocalX - initialVisualCrop.x * scale,
    y: cropLocalY - initialVisualCrop.y * scale,
    width: natW * scale,
    height: natH * scale,
  };

  const minCropSideNat = Math.min(
    Math.min(natW, natH),
    Math.max(12, Math.round(24 / scale))
  );

  return {
    naturalWidth: natW,
    naturalHeight: natH,
    initialSourceCrop,
    initialVisualCrop,
    scale,
    fullLocalRect,
    wasDistorted,
    minCropSideNat,
  };
}

/**
 * Computes outer object width/height needed so that resolveImageFrameMetrics yields
 * an inner content area matching (targetInnerW, targetInnerH) without distortion.
 */
function computeOuterBoxForInnerSize(
  image: ImageObject,
  targetInnerW: number,
  targetInnerH: number
): { width: number; height: number; padLeft: number; padTop: number } {
  const currentMetrics = resolveImageFrameMetrics(
    image,
    deriveGradientCompanionColor
  );
  if (!currentMetrics.hasBackdrop) {
    return {
      width: Math.max(24, Math.round(targetInnerW)),
      height: Math.max(24, Math.round(targetInnerH)),
      padLeft: 0,
      padTop: 0,
    };
  }

  const basePad = currentMetrics.padLeft;
  let outerW = Math.max(24, Math.round(targetInnerW + basePad * 2));
  let outerH: number;

  if (currentMetrics.frameStyle === 'polaroid') {
    const estH = Math.max(
      targetInnerH + basePad * 2 + 18,
      (targetInnerH + basePad * 2) / 0.86
    );
    outerH = Math.max(24, Math.round(estH));
  } else {
    outerH = Math.max(24, Math.round(targetInnerH + basePad * 2));
  }

  // Refine once against resolveImageFrameMetrics so clamped padding aligns cleanly
  const probe = resolveImageFrameMetrics(
    { ...image, width: outerW, height: outerH },
    deriveGradientCompanionColor
  );
  outerW = Math.max(24, Math.round(targetInnerW + probe.padLeft + probe.padRight));
  outerH = Math.max(24, Math.round(targetInnerH + probe.padTop + probe.padBottom));

  return {
    width: outerW,
    height: outerH,
    padLeft: probe.padLeft,
    padTop: probe.padTop,
  };
}

/**
 * Computes an atomic ImageObject patch that applies a crop (in visual coordinates)
 * while preserving true natural pixel aspect ratio, canvas world anchoring,
 * frame padding, rotation, flips, and optional geometric crop mask.
 */
export function computeCroppedObjectPatch(
  image: ImageObject,
  visualCrop: CropRect,
  extras: CropApplyExtras = {}
): Partial<ImageObject> {
  const layout = resolveCropSessionLayout(image);
  const { naturalWidth: natW, naturalHeight: natH, scale, fullLocalRect } = layout;

  const flipX = extras.flipX ?? Boolean(image.flipX);
  const flipY = extras.flipY ?? Boolean(image.flipY);
  const cropShape = extras.cropShape ?? image.cropShape ?? 'rect';
  const extraRotation = extras.extraRotation ?? 0;

  const safeVisual = sanitizeCropRect(visualCrop, natW, natH);
  const roundedVisual: CropRect = {
    x: Math.round(safeVisual.x),
    y: Math.round(safeVisual.y),
    width: Math.max(1, Math.round(safeVisual.width)),
    height: Math.max(1, Math.round(safeVisual.height)),
  };
  // Clamp width/height after rounding
  roundedVisual.width = Math.min(roundedVisual.width, Math.max(1, natW - roundedVisual.x));
  roundedVisual.height = Math.min(roundedVisual.height, Math.max(1, natH - roundedVisual.y));

  const sourceCrop = flipCropCoordinates(roundedVisual, natW, natH, flipX, flipY);
  const fullCover = isFullImageCrop(sourceCrop, natW, natH);

  const effectiveW = fullCover ? natW : roundedVisual.width;
  const effectiveH = fullCover ? natH : roundedVisual.height;
  const effectiveX = fullCover ? 0 : roundedVisual.x;
  const effectiveY = fullCover ? 0 : roundedVisual.y;

  // Preserve exact aspect ratio of the cropped region (NEVER stretch!)
  let targetInnerW = effectiveW * scale;
  let targetInnerH = effectiveH * scale;
  const minInner = 24;
  if (Math.min(targetInnerW, targetInnerH) < minInner) {
    const boost = minInner / Math.max(1, Math.min(targetInnerW, targetInnerH));
    targetInnerW *= boost;
    targetInnerH *= boost;
  }

  const outer = computeOuterBoxForInnerSize(image, targetInnerW, targetInnerH);

  // Local offset of new outer box top-left relative to old object origin
  const localCropX = fullLocalRect.x + effectiveX * scale;
  const localCropY = fullLocalRect.y + effectiveY * scale;
  const dxLocal = localCropX - outer.padLeft;
  const dyLocal = localCropY - outer.padTop;

  const oldRad = (image.rotation * Math.PI) / 180;
  const cosOld = Math.cos(oldRad);
  const sinOld = Math.sin(oldRad);
  let nextX = image.x + dxLocal * cosOld - dyLocal * sinOld;
  let nextY = image.y + dxLocal * sinOld + dyLocal * cosOld;
  let nextRotation = image.rotation;

  if (extraRotation !== 0) {
    // Rotate smoothly around the world center of the new cropped box
    const cx =
      nextX + (outer.width / 2) * cosOld - (outer.height / 2) * sinOld;
    const cy =
      nextY + (outer.width / 2) * sinOld + (outer.height / 2) * cosOld;
    nextRotation = (((image.rotation + extraRotation) % 360) + 360) % 360;
    const newRad = (nextRotation * Math.PI) / 180;
    const cosNew = Math.cos(newRad);
    const sinNew = Math.sin(newRad);
    nextX = cx - (outer.width / 2) * cosNew + (outer.height / 2) * sinNew;
    nextY = cy - (outer.width / 2) * sinNew - (outer.height / 2) * cosNew;
  }

  return {
    x: Math.round(nextX),
    y: Math.round(nextY),
    width: outer.width,
    height: outer.height,
    rotation: nextRotation,
    crop: fullCover ? undefined : sourceCrop,
    cropShape: cropShape === 'rect' ? undefined : cropShape,
    flipX: flipX || undefined,
    flipY: flipY || undefined,
  };
}

/**
 * Restores an image cleanly back to its uncropped full natural aspect ratio & position.
 */
export function computeResetCropPatch(image: ImageObject): Partial<ImageObject> {
  const natW = Math.max(1, image.naturalWidth || Math.round(image.width));
  const natH = Math.max(1, image.naturalHeight || Math.round(image.height));
  return computeCroppedObjectPatch(
    image,
    { x: 0, y: 0, width: natW, height: natH },
    { cropShape: 'rect', flipX: false, flipY: false, extraRotation: 0 }
  );
}

/**
 * Auto-heals a distorted ("lonjong") image while preserving its current crop & center.
 */
export function computeNaturalRatioFixPatch(
  image: ImageObject
): Partial<ImageObject> {
  const layout = resolveCropSessionLayout(image);
  return computeCroppedObjectPatch(image, layout.initialVisualCrop, {
    cropShape: image.cropShape ?? 'rect',
    flipX: Boolean(image.flipX),
    flipY: Boolean(image.flipY),
  });
}

/**
 * Fits the largest centered rectangle matching `targetRatio` (width / height) inside
 * the full natural image, biased toward the center of the current crop box.
 */
export function applyAspectRatioPreset(
  currentCrop: CropRect,
  naturalWidth: number,
  naturalHeight: number,
  targetRatio: number
): CropRect {
  const natW = Math.max(1, naturalWidth);
  const natH = Math.max(1, naturalHeight);
  const ratio = Math.max(0.1, Math.min(10, targetRatio));

  const cx = currentCrop.x + currentCrop.width / 2;
  const cy = currentCrop.y + currentCrop.height / 2;

  // Start by matching the current crop's area / bounding scale so it feels responsive
  const maxW = Math.min(natW, natH * ratio);
  const maxH = maxW / ratio;

  let nextW = currentCrop.width;
  let nextH = nextW / ratio;
  if (nextH > currentCrop.height) {
    nextH = currentCrop.height;
    nextW = nextH * ratio;
  }

  // If the current crop was tiny or full-image, expand nicely up to full-fit bounds
  const areaRatio = (nextW * nextH) / Math.max(1, currentCrop.width * currentCrop.height);
  if (areaRatio < 0.45) {
    nextW = Math.min(maxW, Math.max(nextW, Math.min(currentCrop.width, maxW)));
    nextH = nextW / ratio;
    if (nextH > maxH) {
      nextH = maxH;
      nextW = nextH * ratio;
    }
  }

  nextW = clamp(nextW, Math.min(20, maxW), maxW);
  nextH = nextW / ratio;

  const x = clamp(cx - nextW / 2, 0, Math.max(0, natW - nextW));
  const y = clamp(cy - nextH / 2, 0, Math.max(0, natH - nextH));

  return { x, y, width: nextW, height: nextH };
}

/**
 * Zooms the crop window smoothly around its center (zoom >= 1 zooms in).
 */
export function applyCropZoom(
  currentCrop: CropRect,
  naturalWidth: number,
  naturalHeight: number,
  zoomFactor: number,
  lockedRatio: number | null,
  minSideNat: number
): CropRect {
  const natW = Math.max(1, naturalWidth);
  const natH = Math.max(1, naturalHeight);
  const safeZoom = clamp(zoomFactor, 1, 5);
  const ratio = lockedRatio ?? currentCrop.width / Math.max(1, currentCrop.height);

  // Compute max box with the target ratio that fits inside natural image
  const maxW = Math.min(natW, natH * ratio);
  const maxH = maxW / ratio;

  let nextW = maxW / safeZoom;
  let nextH = maxH / safeZoom;

  if (Math.min(nextW, nextH) < minSideNat) {
    const scaleUp = minSideNat / Math.max(1, Math.min(nextW, nextH));
    nextW = Math.min(maxW, nextW * scaleUp);
    nextH = nextW / ratio;
  }

  const cx = currentCrop.x + currentCrop.width / 2;
  const cy = currentCrop.y + currentCrop.height / 2;
  const x = clamp(cx - nextW / 2, 0, Math.max(0, natW - nextW));
  const y = clamp(cy - nextH / 2, 0, Math.max(0, natH - nextH));

  return { x, y, width: nextW, height: nextH };
}

/**
 * Computes current effective zoom level (1.0 = full fit for current ratio, >1 = zoomed in).
 */
export function computeCropZoomLevel(
  crop: CropRect,
  naturalWidth: number,
  naturalHeight: number
): number {
  const ratio = crop.width / Math.max(1, crop.height);
  const maxW = Math.min(naturalWidth, naturalHeight * ratio);
  if (crop.width <= 0) return 1;
  return clamp(maxW / crop.width, 1, 5);
}

/**
 * Direct-manipulation resize/move math for all 8 border handles + interior move drag.
 */
export function resizeCropRectByHandle(
  startCrop: CropRect,
  handle: CropDragHandle,
  dxNat: number,
  dyNat: number,
  naturalWidth: number,
  naturalHeight: number,
  lockedRatio: number | null,
  minSideNat = 16
): CropRect {
  const natW = Math.max(1, naturalWidth);
  const natH = Math.max(1, naturalHeight);
  const minS = Math.min(minSideNat, natW, natH);

  if (handle === 'move') {
    return {
      x: clamp(startCrop.x + dxNat, 0, Math.max(0, natW - startCrop.width)),
      y: clamp(startCrop.y + dyNat, 0, Math.max(0, natH - startCrop.height)),
      width: startCrop.width,
      height: startCrop.height,
    };
  }

  const startRight = startCrop.x + startCrop.width;
  const startBottom = startCrop.y + startCrop.height;

  // Free resize mode
  if (!lockedRatio || lockedRatio <= 0) {
    let left = startCrop.x;
    let top = startCrop.y;
    let right = startRight;
    let bottom = startBottom;

    if (handle.includes('w')) {
      left = clamp(startCrop.x + dxNat, 0, startRight - minS);
    }
    if (handle.includes('e')) {
      right = clamp(startRight + dxNat, startCrop.x + minS, natW);
    }
    if (handle.includes('n')) {
      top = clamp(startCrop.y + dyNat, 0, startBottom - minS);
    }
    if (handle.includes('s')) {
      bottom = clamp(startBottom + dyNat, startCrop.y + minS, natH);
    }

    return {
      x: left,
      y: top,
      width: Math.max(minS, right - left),
      height: Math.max(minS, bottom - top),
    };
  }

  // Aspect-ratio locked resize
  const r = lockedRatio;
  const minW = r >= 1 ? minS * r : minS;
  const minH = r >= 1 ? minS : minS / r;

  // Edge handles anchor the opposite edge midpoint
  if (handle === 'n' || handle === 's') {
    const anchorY = handle === 'n' ? startBottom : startCrop.y;
    const centerX = startCrop.x + startCrop.width / 2;
    const availH = handle === 'n' ? anchorY : natH - anchorY;
    const maxWBySides = Math.min(centerX, natW - centerX) * 2;
    const maxH = Math.min(availH, maxWBySides / r);
    const rawH =
      handle === 'n' ? startCrop.height - dyNat : startCrop.height + dyNat;
    const nextH = clamp(rawH, Math.min(minH, maxH), maxH);
    const nextW = nextH * r;
    return {
      x: clamp(centerX - nextW / 2, 0, Math.max(0, natW - nextW)),
      y: handle === 'n' ? anchorY - nextH : anchorY,
      width: nextW,
      height: nextH,
    };
  }

  if (handle === 'w' || handle === 'e') {
    const anchorX = handle === 'w' ? startRight : startCrop.x;
    const centerY = startCrop.y + startCrop.height / 2;
    const availW = handle === 'w' ? anchorX : natW - anchorX;
    const maxHBySides = Math.min(centerY, natH - centerY) * 2;
    const maxW = Math.min(availW, maxHBySides * r);
    const rawW =
      handle === 'w' ? startCrop.width - dxNat : startCrop.width + dxNat;
    const nextW = clamp(rawW, Math.min(minW, maxW), maxW);
    const nextH = nextW / r;
    return {
      x: handle === 'w' ? anchorX - nextW : anchorX,
      y: clamp(centerY - nextH / 2, 0, Math.max(0, natH - nextH)),
      width: nextW,
      height: nextH,
    };
  }

  // Corner handles anchor the exact opposite corner
  const anchorX = handle.includes('w') ? startRight : startCrop.x;
  const anchorY = handle.includes('n') ? startBottom : startCrop.y;
  const availW = handle.includes('w') ? anchorX : natW - anchorX;
  const availH = handle.includes('n') ? anchorY : natH - anchorY;
  const maxW = Math.min(availW, availH * r);

  const rawW = handle.includes('w')
    ? startCrop.width - dxNat
    : startCrop.width + dxNat;
  const rawH = handle.includes('n')
    ? startCrop.height - dyNat
    : startCrop.height + dyNat;

  // Choose whichever axis changed proportionally more for natural diagonal feel
  const candWFromX = rawW;
  const candWFromY = rawH * r;
  const desiredW =
    Math.abs(candWFromX - startCrop.width) >= Math.abs(candWFromY - startCrop.width)
      ? candWFromX
      : candWFromY;

  const nextW = clamp(desiredW, Math.min(minW, maxW), maxW);
  const nextH = nextW / r;

  return {
    x: handle.includes('w') ? anchorX - nextW : anchorX,
    y: handle.includes('n') ? anchorY - nextH : anchorY,
    width: nextW,
    height: nextH,
  };
}

/**
 * Returns CSS `clip-path` for non-rectangular crop masks (used in Crop Studio & AnimatedMediaOverlay).
 */
export function getCropShapeCssClipPath(
  cropShape: ImageCropShape | undefined
): string | undefined {
  switch (cropShape) {
    case 'circle':
      return 'ellipse(50% 50% at 50% 50%)';
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    case 'hexagon':
      return 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)';
    default:
      return undefined;
  }
}

/**
 * Traces a geometric crop shape path onto a Canvas 2D context (for Konva clipFunc).
 */
export function traceCropShapeCanvasPath(
  ctx: CanvasRenderingContext2D,
  cropShape: ImageCropShape | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  ctx.beginPath();
  if (cropShape === 'circle') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (cropShape === 'diamond') {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else if (cropShape === 'hexagon') {
    ctx.moveTo(x + w * 0.25, y);
    ctx.lineTo(x + w * 0.75, y);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.lineTo(x + w * 0.75, y + h);
    ctx.lineTo(x + w * 0.25, y + h);
    ctx.lineTo(x, y + h * 0.5);
    ctx.closePath();
  } else {
    const r = Math.max(
      0,
      Math.min(
        Math.min(w, h) / 2,
        cropShape === 'rounded' ? Math.max(radius, Math.min(w, h) * 0.14) : radius
      )
    );
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/**
 * Returns SVG shape markup for `<clipPath>` or border stroke matching `cropShape`.
 */
export function buildCropShapeSvgElement(
  cropShape: ImageCropShape | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  extraAttrs = ''
): string {
  if (cropShape === 'circle') {
    return `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}"${extraAttrs} />`;
  }
  if (cropShape === 'diamond') {
    const pts = [
      `${(x + w / 2).toFixed(1)},${y.toFixed(1)}`,
      `${(x + w).toFixed(1)},${(y + h / 2).toFixed(1)}`,
      `${(x + w / 2).toFixed(1)},${(y + h).toFixed(1)}`,
      `${x.toFixed(1)},${(y + h / 2).toFixed(1)}`,
    ].join(' ');
    return `<polygon points="${pts}"${extraAttrs} />`;
  }
  if (cropShape === 'hexagon') {
    const pts = [
      `${(x + w * 0.25).toFixed(1)},${y.toFixed(1)}`,
      `${(x + w * 0.75).toFixed(1)},${y.toFixed(1)}`,
      `${(x + w).toFixed(1)},${(y + h * 0.5).toFixed(1)}`,
      `${(x + w * 0.75).toFixed(1)},${(y + h).toFixed(1)}`,
      `${(x + w * 0.25).toFixed(1)},${(y + h).toFixed(1)}`,
      `${x.toFixed(1)},${(y + h * 0.5).toFixed(1)}`,
    ].join(' ');
    return `<polygon points="${pts}"${extraAttrs} />`;
  }
  const r =
    cropShape === 'rounded'
      ? Math.max(radius, Math.min(w, h) * 0.14)
      : radius;
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.max(0, r).toFixed(1)}"${extraAttrs} />`;
}

/**
 * Formats a clean aspect ratio label for the live HUD pill (e.g., "16:9", "1:1", "4:5").
 */
export function formatAspectRatioBadge(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '1:1';
  const r = width / height;
  const known: Array<[number, string]> = [
    [1, '1:1'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [3 / 2, '3:2'],
    [2 / 3, '2:3'],
    [21 / 9, '21:9'],
  ];
  for (const [val, label] of known) {
    if (Math.abs(r - val) < 0.025) return label;
  }
  return `${r.toFixed(2)}:1`;
}
