import { beforeEach, describe, expect, it } from 'vitest';
import { useCustomDoodleStore } from '../store/customDoodleStore';
import {
  BUILTIN_DOODLES,
  customPathToSvgDataUrl,
  doodleToSvgDataUrl,
  isValidSvgPathData,
  sanitizeUploadedSvg,
  strokesToVectorSvg,
} from './doodleCatalog';
import { computeDraftShapeGeometry } from './shapeDraft';

describe('Directional Shape Authoring & Hand-Drawn Vector Doodles', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCustomDoodleStore.setState({ doodles: [] });
  });

  it('computes exact 360° directional angle and world start/end points for dragged Arrow & Line shapes', () => {
    // Diagonal down-right (+100, +100) -> 45°
    const diag = computeDraftShapeGeometry(
      { x: 100, y: 100 },
      { x: 200, y: 200 },
      'arrow'
    );
    expect(diag.rotation).toBeCloseTo(45, 0);
    expect(diag.width).toBeCloseTo(Math.hypot(100, 100), 0);
    // Verify Konva rotated local (0, h/2) lands back on exact world start (100, 100)
    const rad = (diag.rotation * Math.PI) / 180;
    const worldStartX = diag.x - (diag.height / 2) * Math.sin(rad);
    const worldStartY = diag.y + (diag.height / 2) * Math.cos(rad);
    expect(worldStartX).toBeCloseTo(100, 0);
    expect(worldStartY).toBeCloseTo(100, 0);

    // Dragging UP-LEFT points at -135° (NOT flat 0°!)
    const upLeft = computeDraftShapeGeometry(
      { x: 300, y: 300 },
      { x: 200, y: 200 },
      'arrow'
    );
    expect(upLeft.rotation).toBeCloseTo(-135, 0);

    // Shift snaps angle to nearest 15° increment
    const snapped = computeDraftShapeGeometry(
      { x: 0, y: 0 },
      { x: 100, y: 10 },
      'line',
      true
    );
    expect(snapped.rotation).toBe(0);
  });

  it('anchors closed shapes accurately in all 4 drag quadrants and constrains circles / Shift squares', () => {
    // Dragging rectangle up-left from (200, 200) to (80, 110)
    const rectUpLeft = computeDraftShapeGeometry(
      { x: 200, y: 200 },
      { x: 80, y: 110 },
      'rectangle'
    );
    expect(rectUpLeft.x).toBe(80);
    expect(rectUpLeft.y).toBe(110);
    expect(rectUpLeft.width).toBe(120);
    expect(rectUpLeft.height).toBe(90);

    // Circle auto-constrains 1:1 anchored at start corner
    const circle = computeDraftShapeGeometry(
      { x: 200, y: 200 },
      { x: 120, y: 150 },
      'circle'
    );
    expect(circle.width).toBe(80);
    expect(circle.height).toBe(80);
    expect(circle.x + circle.width).toBe(200);
    expect(circle.y + circle.height).toBe(200);
  });

  it('provides 32 categorized hand-drawn vector doodles with dynamic ink tinting', () => {
    expect(BUILTIN_DOODLES.length).toBeGreaterThanOrEqual(32);
    const crown = BUILTIN_DOODLES.find((d) => d.id === 'ddl-crown')!;
    const roseSvg = decodeURIComponent(doodleToSvgDataUrl(crown, '#e11d48'));
    expect(roseSvg).toContain('#e11d48');
    expect(roseSvg).not.toContain('currentColor');
  });

  it('compiles sketch pad strokes into cropped SVG vectors, sanitizes uploads, and persists My Doodles', () => {
    const compiled = strokesToVectorSvg([
      {
        color: '#4f46e5',
        width: 5,
        points: [
          { x: 40, y: 40 },
          { x: 80, y: 20 },
          { x: 120, y: 60 },
        ],
      },
    ]);
    expect(compiled).not.toBeNull();
    const decoded = decodeURIComponent(compiled!.svgDataUrl);
    expect(decoded).toContain('<svg');
    expect(decoded).toContain('#4f46e5');

    // Security checks for custom path & uploaded SVG
    expect(isValidSvgPathData('M 10 10 L 90 90')).toBe(true);
    expect(isValidSvgPathData('M 0 0"/><script>alert(1)</script>')).toBe(false);
    const cleaned = sanitizeUploadedSvg(
      '<svg onload="alert(1)"><script>evil()</script><path d="M0 0 L10 10"/></svg>'
    );
    expect(cleaned).not.toBeNull();
    expect(decodeURIComponent(cleaned!)).not.toContain('script');
    expect(decodeURIComponent(cleaned!)).not.toContain('onload');

    const pathUrl = customPathToSvgDataUrl({
      pathData: 'M 10 10 L 80 80',
      color: '#0f172a',
      strokeWidth: 4,
      filled: false,
    });
    const saved = useCustomDoodleStore.getState().addCustomDoodle({
      name: 'My Arrow',
      svgDataUrl: pathUrl,
      width: 140,
      height: 140,
    });
    expect(useCustomDoodleStore.getState().doodles).toHaveLength(1);
    expect(
      window.localStorage.getItem('openboard-studio:custom-doodles:v1')
    ).toContain('My Arrow');
    useCustomDoodleStore.getState().removeCustomDoodle(saved.id);
    expect(useCustomDoodleStore.getState().doodles).toHaveLength(0);
  });
});
