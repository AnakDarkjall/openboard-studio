import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MIN_ZOOM } from '../types/canvas';
import {
  centerViewportOnPoint,
  clampZoom,
  computeAdaptiveGridStep,
  fitBoundsToViewport,
  formatZoomPercent,
  getNextZoomStep,
  getVisibleWorldBounds,
  screenToWorld,
  snapPoint,
  snapValue,
  worldToScreen,
  zoomAtPoint,
} from './geometry';

describe('Infinite Canvas Geometry Engine', () => {
  it('clamps zoom scale inside [MIN_ZOOM, MAX_ZOOM] and guards invalid values', () => {
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
    expect(clampZoom(50)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(-2)).toBe(1);
  });

  it('performs lossless screenToWorld and worldToScreen round-trips', () => {
    const viewport = { x: 340, y: -120, scale: 1.75 };
    const screenPt = { x: 612, y: 290 };
    const worldPt = screenToWorld(screenPt, viewport);
    const backToScreen = worldToScreen(worldPt, viewport);

    expect(backToScreen.x).toBeCloseTo(screenPt.x, 8);
    expect(backToScreen.y).toBeCloseTo(screenPt.y, 8);
  });

  it('keeps the cursor world coordinate fixed during cursor-centered zoom', () => {
    const viewport = { x: 200, y: 150, scale: 1 };
    const cursor = { x: 480, y: 310 };
    const worldBefore = screenToWorld(cursor, viewport);

    const zoomedIn = zoomAtPoint(viewport, cursor, 2.5);
    const worldAfter = screenToWorld(cursor, zoomedIn);

    expect(zoomedIn.scale).toBe(2.5);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 8);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 8);
  });

  it('steps cleanly through zoom presets in both directions', () => {
    expect(getNextZoomStep(1, 'in')).toBe(1.25);
    expect(getNextZoomStep(1, 'out')).toBe(0.75);
    expect(getNextZoomStep(MAX_ZOOM, 'in')).toBe(MAX_ZOOM);
    expect(getNextZoomStep(MIN_ZOOM, 'out')).toBe(MIN_ZOOM);
  });

  it('snaps values and points to grid intervals', () => {
    expect(snapValue(37, 24)).toBe(48);
    expect(snapValue(-11, 24)).toBeCloseTo(0, 8);
    expect(snapPoint({ x: 100, y: -55 }, 24)).toEqual({ x: 96, y: -48 });
  });

  it('computes visible world bounds accurately', () => {
    const bounds = getVisibleWorldBounds(
      { x: 500, y: 300, scale: 2 },
      { width: 1000, height: 600 }
    );
    expect(bounds).toEqual({
      minX: -250,
      minY: -150,
      maxX: 250,
      maxY: 150,
    });
  });

  it('adapts grid step when zoomed far out so lines stay readable', () => {
    expect(computeAdaptiveGridStep(1, 24)).toBe(24);
    expect(computeAdaptiveGridStep(0.5, 24)).toBe(48);
    expect(computeAdaptiveGridStep(0.1, 24)).toBe(192);
  });

  it('fits world bounds centered inside the stage with padding', () => {
    const fitted = fitBoundsToViewport(
      { minX: -200, minY: -100, maxX: 200, maxY: 100 },
      { width: 1000, height: 600 },
      100
    );
    // World center (0, 0) should land at stage center (500, 300)
    const centerOnScreen = worldToScreen({ x: 0, y: 0 }, fitted);
    expect(centerOnScreen.x).toBeCloseTo(500, 6);
    expect(centerOnScreen.y).toBeCloseTo(300, 6);
    expect(fitted.scale).toBe(1.5);
  });

  it('centers viewport on target world coordinate and formats zoom labels', () => {
    const vp = centerViewportOnPoint(
      { x: 120, y: -80 },
      { width: 1200, height: 800 },
      1.5
    );
    expect(worldToScreen({ x: 120, y: -80 }, vp)).toEqual({ x: 600, y: 400 });
    expect(formatZoomPercent(0.754)).toBe('75%');
  });
});
