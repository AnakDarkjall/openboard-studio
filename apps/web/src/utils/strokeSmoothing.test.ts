import { describe, expect, it } from 'vitest';
import {
  chaikinSmooth,
  finalizeSmoothStroke,
  simplifyPoints,
  StrokeStabilizer,
} from './strokeSmoothing';
import { estimateTextBoxHeight } from './textLayout';

describe('Stroke Stabilizer & Freehand Curve Smoothing', () => {
  it('dampens jitter and large fast pointer jumps into smooth sub-stepped curves', () => {
    const stabilizer = new StrokeStabilizer(
      { x: 100, y: 100 },
      { smoothing: 0.65, minSampleDistance: 1.5 }
    );

    // Feed a fast, jittery zigzag sweep
    for (let i = 1; i <= 12; i += 1) {
      const jitter = (i % 2 === 0 ? 1 : -1) * 10;
      stabilizer.addRawPoint({ x: 100 + i * 25, y: 100 + jitter });
    }

    const midPts = [...stabilizer.getPoints()];
    expect(midPts.length).toBeGreaterThanOrEqual(20);

    // Stabilized Y amplitude during the zigzag sweep must be far calmer than raw +/-10px jitter
    let maxAbsY = 0;
    for (let i = 1; i < midPts.length; i += 2) {
      maxAbsY = Math.max(maxAbsY, Math.abs(midPts[i] ?? 0));
    }
    expect(maxAbsY).toBeLessThan(5);

    // Flushing settles cleanly toward the final pointer endpoint
    const flushed = stabilizer.flush();
    expect(flushed.length).toBeGreaterThanOrEqual(midPts.length);
  });

  it('simplifies noisy points and subdivides into smooth C1 Chaikin curves while preserving endpoints', () => {
    const sharpL = [
      { x: 0, y: 0 },
      { x: 50, y: 0.1 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    const simplified = simplifyPoints(sharpL, 1);
    expect(simplified).toHaveLength(3);

    const smoothed = chaikinSmooth(simplified, 2);
    expect(smoothed.length).toBeGreaterThan(simplified.length);
    // Exact endpoints preserved
    expect(smoothed[0]).toEqual({ x: 0, y: 0 });
    expect(smoothed[smoothed.length - 1]).toEqual({ x: 100, y: 100 });
  });

  it('supports single-click dot strokes cleanly and normalizes bounds', () => {
    const dot = finalizeSmoothStroke([0, 0], { x: 42, y: 84 }, {
      smoothing: 0.6,
      strokeWidth: 4,
    });
    expect(dot.x).toBe(42);
    expect(dot.y).toBe(84);
    expect(dot.points.length).toBe(4);
    expect(dot.width).toBeGreaterThanOrEqual(8);
  });

  it('estimates wrapped Text Box height accurately when width narrows or font size grows', () => {
    const wideH = estimateTextBoxHeight({
      text: 'Rakit PC REZA',
      width: 260,
      fontSize: 20,
      fontFamily: 'JetBrains Mono, monospace',
      fontWeight: 'bold',
    });
    const narrowH = estimateTextBoxHeight({
      text: 'Rakit PC REZA',
      width: 75,
      fontSize: 20,
      fontFamily: 'JetBrains Mono, monospace',
      fontWeight: 'bold',
    });
    const bigFontH = estimateTextBoxHeight({
      text: 'Rakit PC REZA',
      width: 260,
      fontSize: 48,
      fontFamily: 'JetBrains Mono, monospace',
      fontWeight: 'bold',
    });

    expect(narrowH).toBeGreaterThan(wideH);
    expect(bigFontH).toBeGreaterThan(wideH);
  });
});
