import type { ImageObject } from '@openboard/shared';
import { describe, expect, it } from 'vitest';
import { generateBoardSvg } from './exportImport';
import {
  applyAspectRatioPreset,
  applyCropZoom,
  computeCroppedObjectPatch,
  computeNaturalRatioFixPatch,
  computeResetCropPatch,
  flipCropCoordinates,
  isImageAspectDistorted,
  resizeCropRectByHandle,
  resolveCropSessionLayout,
} from './imageCrop';
import { resolveImageFrameMetrics } from './surfaceStyle';
import { deriveGradientCompanionColor } from './textListHelper';

function makeImage(overrides: Partial<ImageObject> = {}): ImageObject {
  const now = '2026-12-04T00:00:00.000Z';
  return {
    id: 'img-test-1',
    type: 'image',
    assetId: 'asset-1',
    src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    alt: 'Test Photo',
    naturalWidth: 1000,
    naturalHeight: 800,
    x: 100,
    y: 200,
    width: 500,
    height: 400,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    lockAspectRatio: true,
    groupId: null,
    frameId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Pro Image Crop Engine (Zero-Distortion & Direct Manipulation)', () => {
  it('preserves exact natural aspect ratio and world anchor when cropping a tall screenshot', () => {
    // Tall Instagram-style screenshot (1920 x 7524) displayed undistorted at scale 0.1
    const tall = makeImage({
      naturalWidth: 1920,
      naturalHeight: 7524,
      x: -800,
      y: -300,
      width: 192,
      height: 752,
    });

    // Crop Left 20%..100% (width 1536), Top 10%..60% (height 3762)
    const visualCrop = { x: 384, y: 752, width: 1536, height: 3762 };
    const patch = computeCroppedObjectPatch(tall, visualCrop);

    expect(patch.crop).toEqual(visualCrop);
    // Exact aspect ratio must match crop (NEVER stretched / lonjong!)
    const expectedRatio = visualCrop.width / visualCrop.height;
    const actualRatio = (patch.width ?? 1) / (patch.height ?? 1);
    expect(Math.abs(actualRatio - expectedRatio)).toBeLessThan(0.015);

    // Cropped region must remain anchored in the exact world location
    expect(patch.x).toBe(Math.round(-800 + 384 * 0.1));
    expect(patch.y).toBe(Math.round(-300 + 752 * 0.1));
  });

  it('detects and auto-heals a previously distorted ("lonjong") image', () => {
    // Reproduce the user's exact broken state: 1920x7524 cropped to 1536x4815 inside 391x686
    const distorted = makeImage({
      naturalWidth: 1920,
      naturalHeight: 7524,
      x: -855,
      y: -356,
      width: 391,
      height: 686,
      crop: { x: 384, y: 0, width: 1536, height: 4815 },
    });

    expect(isImageAspectDistorted(distorted)).toBe(true);
    const layout = resolveCropSessionLayout(distorted);
    expect(layout.wasDistorted).toBe(true);

    const healedPatch = computeNaturalRatioFixPatch(distorted);
    const healedObj: ImageObject = { ...distorted, ...healedPatch };
    expect(isImageAspectDistorted(healedObj)).toBe(false);

    const expectedRatio = 1536 / 4815;
    expect(Math.abs(healedObj.width / healedObj.height - expectedRatio)).toBeLessThan(0.015);
  });

  it('supports non-destructive re-cropping and lossless Reset back to original bounds', () => {
    const original = makeImage({
      naturalWidth: 1000,
      naturalHeight: 800,
      x: 100,
      y: 200,
      width: 500,
      height: 400,
    });

    // Step 1: Crop to inner sub-region (scale = 0.5)
    const crop1 = { x: 200, y: 100, width: 600, height: 400 };
    const afterCrop1: ImageObject = {
      ...original,
      ...computeCroppedObjectPatch(original, crop1),
    };
    expect(afterCrop1.x).toBe(200);
    expect(afterCrop1.y).toBe(250);
    expect(afterCrop1.width).toBe(300);
    expect(afterCrop1.height).toBe(200);

    // Step 2: Re-open Crop Studio -> full ghost image must align right back to (100, 200, 500, 400)
    const session2 = resolveCropSessionLayout(afterCrop1);
    expect(session2.wasDistorted).toBe(false);
    expect(afterCrop1.x + session2.fullLocalRect.x).toBeCloseTo(100, 1);
    expect(afterCrop1.y + session2.fullLocalRect.y).toBeCloseTo(200, 1);
    expect(session2.fullLocalRect.width).toBeCloseTo(500, 1);
    expect(session2.fullLocalRect.height).toBeCloseTo(400, 1);

    // Step 3: Reset restores exact original world bounds and clears crop
    const resetPatch = computeResetCropPatch(afterCrop1);
    expect(resetPatch.crop).toBeUndefined();
    expect(resetPatch.x).toBe(100);
    expect(resetPatch.y).toBe(200);
    expect(resetPatch.width).toBe(500);
    expect(resetPatch.height).toBe(400);
  });

  it('preserves inner image aspect ratio when cropping Polaroid-framed images and rotated images', () => {
    const polaroid = makeImage({
      naturalWidth: 800,
      naturalHeight: 800,
      x: 0,
      y: 0,
      width: 220,
      height: 256,
      frameStyle: 'polaroid',
      framePadding: 10,
      backgroundColor: '#ffffff',
    });
    const patched: ImageObject = {
      ...polaroid,
      ...computeCroppedObjectPatch(polaroid, {
        x: 0,
        y: 200,
        width: 800,
        height: 400,
      }),
    };
    const inner = resolveImageFrameMetrics(patched, deriveGradientCompanionColor);
    expect(Math.abs(inner.innerW / inner.innerH - 2)).toBeLessThan(0.06);

    // Rotated 90° image + extra 90° rotation inside Crop Studio
    const rotated = makeImage({
      naturalWidth: 1000,
      naturalHeight: 500,
      x: 300,
      y: 100,
      width: 400,
      height: 200,
      rotation: 90,
    });
    const rotPatch = computeCroppedObjectPatch(
      rotated,
      { x: 0, y: 0, width: 500, height: 500 },
      { extraRotation: 90, cropShape: 'circle' }
    );
    expect(rotPatch.rotation).toBe(180);
    expect(rotPatch.width).toBe(200);
    expect(rotPatch.height).toBe(200);
    expect(rotPatch.cropShape).toBe('circle');
  });

  it('handles direct border dragging (8 handles + interior move), aspect presets, flips, and zoom', () => {
    const start = { x: 100, y: 100, width: 400, height: 300 };

    // Drag interior move clamped inside bounds
    const moved = resizeCropRectByHandle(start, 'move', 600, -200, 1000, 800, null, 20);
    expect(moved).toEqual({ x: 600, y: 0, width: 400, height: 300 });

    // Free drag West and South handles independently
    const draggedW = resizeCropRectByHandle(start, 'w', 50, 0, 1000, 800, null, 20);
    expect(draggedW).toEqual({ x: 150, y: 100, width: 350, height: 300 });
    const draggedS = resizeCropRectByHandle(start, 's', 0, 120, 1000, 800, null, 20);
    expect(draggedS).toEqual({ x: 100, y: 100, width: 400, height: 420 });

    // Aspect-locked 1:1 corner SE drag maintains exact square ratio
    const squareStart = { x: 100, y: 100, width: 300, height: 300 };
    const draggedSE = resizeCropRectByHandle(
      squareStart,
      'se',
      150,
      20,
      1000,
      800,
      1,
      20
    );
    expect(draggedSE.x).toBe(100);
    expect(draggedSE.y).toBe(100);
    expect(draggedSE.width).toBeCloseTo(draggedSE.height, 4);
    expect(draggedSE.width).toBeCloseTo(450, 4);

    // 16:9 preset & zoom around center
    const wide = applyAspectRatioPreset(
      { x: 0, y: 0, width: 1000, height: 800 },
      1000,
      800,
      16 / 9
    );
    expect(wide.width / wide.height).toBeCloseTo(16 / 9, 3);

    const zoomed = applyCropZoom(wide, 1000, 800, 2, 16 / 9, 20);
    expect(zoomed.width).toBeCloseTo(wide.width / 2, 1);
    expect(zoomed.width / zoomed.height).toBeCloseTo(16 / 9, 3);

    // Flip coordinate mapping is self-inverse and mirrors left/right properly
    const vis = { x: 600, y: 100, width: 300, height: 200 };
    const src = flipCropCoordinates(vis, 1000, 800, true, false);
    expect(src).toEqual({ x: 100, y: 100, width: 300, height: 200 });
    expect(flipCropCoordinates(src, 1000, 800, true, false)).toEqual(vis);
  });

  it('exports cropped, masked (circle/hexagon), and flipped images accurately to SVG', () => {
    const croppedImg = makeImage({
      id: 'img-circle',
      naturalWidth: 1000,
      naturalHeight: 1000,
      x: 50,
      y: 50,
      width: 200,
      height: 200,
      crop: { x: 250, y: 250, width: 500, height: 500 },
      cropShape: 'circle',
      flipX: true,
    });

    const { svg } = generateBoardSvg({ [croppedImg.id]: croppedImg });
    expect(svg).toContain('<ellipse');
    expect(svg).toContain('scale(-1,1)');
    // Scaled full image should be 400x400 shifted to (-100, -100) so [250..750] fills [0..200]
    expect(svg).toContain('x="-100.0" y="-100.0" width="400.0" height="400.0"');
  });
});
