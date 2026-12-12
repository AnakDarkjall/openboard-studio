import type { Point } from '@openboard/shared';

/**
 * Real-time freehand stroke stabilizer & post-stroke curve refinement.
 *
 * Uses velocity-aware exponential smoothing (lazy-brush stabilization) during
 * drawing so fast or jittery mouse/trackpad movements feel calm, controlled,
 * and fluid, followed by Ramer-Douglas-Peucker simplification + Chaikin
 * corner-cutting subdivision on stroke release for loop-free smooth curves.
 */

export interface StabilizerConfig {
  /** Smoothing strength from 0 (raw input) to 0.9 (maximum calm glide). Default 0.6. */
  smoothing: number;
  /** Minimum world-space distance between recorded samples (zoom-adjusted). */
  minSampleDistance: number;
}

export class StrokeStabilizer {
  private readonly smoothing: number;
  private readonly minSampleDistance: number;
  private smoothed: Point;
  private lastEmitted: Point;
  private rawLast: Point;
  private readonly origin: Point;
  private readonly points: number[];

  constructor(origin: Point, config: StabilizerConfig) {
    this.smoothing = Math.max(0, Math.min(0.9, config.smoothing));
    this.minSampleDistance = Math.max(0.4, config.minSampleDistance);
    this.origin = { x: origin.x, y: origin.y };
    this.smoothed = { x: origin.x, y: origin.y };
    this.lastEmitted = { x: origin.x, y: origin.y };
    this.rawLast = { x: origin.x, y: origin.y };
    this.points = [0, 0];
  }

  /**
   * Feeds a raw world-space pointer position and appends stabilized points.
   * Returns true if at least one new point was appended.
   */
  addRawPoint(raw: Point): boolean {
    this.rawLast = { x: raw.x, y: raw.y };

    if (this.smoothing <= 0.01) {
      this.smoothed = { x: raw.x, y: raw.y };
      return this.tryEmit(this.smoothed);
    }

    const dx = raw.x - this.smoothed.x;
    const dy = raw.y - this.smoothed.y;
    const dist = Math.hypot(dx, dy);

    // Deadzone micro-jitter suppression (keeps tiny hand tremors out of strokes)
    const deadzone = this.minSampleDistance * (0.35 + this.smoothing * 0.55);
    if (dist < deadzone) {
      return false;
    }

    // Sub-step large fast mouse jumps so quick flicks glide smoothly instead of jumping
    const maxStep = Math.max(this.minSampleDistance * 2.5, 6);
    const steps = Math.max(1, Math.min(12, Math.ceil(dist / maxStep)));

    // Lower alpha = slower, calmer, smoother glide behind pointer (non-linear curve feels natural)
    const baseAlpha = Math.max(0.06, Math.pow(1 - this.smoothing, 1.5));
    // Slightly dampen very fast spikes while keeping intentional sweeps responsive
    const speedFactor = dist > maxStep * 4 ? 0.78 : 1;
    const stepAlpha = 1 - Math.pow(1 - baseAlpha * speedFactor, 1 / steps);

    let emitted = false;
    for (let i = 0; i < steps; i += 1) {
      this.smoothed = {
        x: this.smoothed.x + (raw.x - this.smoothed.x) * stepAlpha,
        y: this.smoothed.y + (raw.y - this.smoothed.y) * stepAlpha,
      };
      if (this.tryEmit(this.smoothed)) {
        emitted = true;
      }
    }

    return emitted;
  }

  /**
   * Gently settles the trailing stabilized tip toward the final pointer location on mouseup
   * so strokes end cleanly without falling short or jerking abruptly.
   */
  flush(): number[] {
    if (this.smoothing > 0.01) {
      const catchupSteps = 4;
      for (let i = 0; i < catchupSteps; i += 1) {
        const t = (i + 1) / catchupSteps;
        this.smoothed = {
          x: this.smoothed.x + (this.rawLast.x - this.smoothed.x) * (0.35 + 0.35 * t),
          y: this.smoothed.y + (this.rawLast.y - this.smoothed.y) * (0.35 + 0.35 * t),
        };
        this.tryEmit(this.smoothed, true);
      }
    }
    return this.points;
  }

  getPoints(): number[] {
    return this.points;
  }

  getOrigin(): Point {
    return this.origin;
  }

  private tryEmit(pt: Point, force = false): boolean {
    const dist = Math.hypot(pt.x - this.lastEmitted.x, pt.y - this.lastEmitted.y);
    if (!force && dist < this.minSampleDistance) {
      return false;
    }
    if (force && dist < 0.25) {
      return false;
    }
    this.lastEmitted = { x: pt.x, y: pt.y };
    this.points.push(pt.x - this.origin.x, pt.y - this.origin.y);
    return true;
  }
}

function pointToSegmentDistSq(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return (p.x - projX) ** 2 + (p.y - projY) ** 2;
}

/** Ramer-Douglas-Peucker polyline simplification */
export function simplifyPoints(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 2 || epsilon <= 0) return pts;

  const epsSq = epsilon * epsilon;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDistSq = -1;
    let maxIdx = -1;
    const a = pts[start]!;
    const b = pts[end]!;
    for (let i = start + 1; i < end; i += 1) {
      const dSq = pointToSegmentDistSq(pts[i]!, a, b);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        maxIdx = i;
      }
    }
    if (maxDistSq > epsSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const out: Point[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    if (keep[i]) out.push(pts[i]!);
  }
  return out;
}

/**
 * Chaikin corner-cutting subdivision (endpoint-preserving) produces silky C1
 * continuous curves without Catmull-Rom/Konva tension overshoot loops.
 */
export function chaikinSmooth(pts: Point[], iterations = 2): Point[] {
  if (pts.length <= 2 || iterations <= 0) return pts;
  let current = pts;

  for (let iter = 0; iter < iterations; iter += 1) {
    const next: Point[] = [current[0]!];
    for (let i = 0; i < current.length - 1; i += 1) {
      const p0 = current[i]!;
      const p1 = current[i + 1]!;
      next.push({
        x: 0.75 * p0.x + 0.25 * p1.x,
        y: 0.75 * p0.y + 0.25 * p1.y,
      });
      next.push({
        x: 0.25 * p0.x + 0.75 * p1.x,
        y: 0.25 * p0.y + 0.75 * p1.y,
      });
    }
    next.push(current[current.length - 1]!);
    current = next;
  }

  return current;
}

/**
 * Takes flat relative points `[x0, y0, x1, y1, ...]`, applies simplification and
 * Chaikin smoothing according to smoothing level, and returns normalized points
 * starting from `(0, 0)` along with tight bounding box offset & size.
 */
export function finalizeSmoothStroke(
  rawFlatPoints: number[],
  origin: Point,
  options: { smoothing: number; strokeWidth: number }
): {
  x: number;
  y: number;
  width: number;
  height: number;
  points: number[];
} {
  const pts: Point[] = [];
  for (let i = 0; i < rawFlatPoints.length - 1; i += 2) {
    pts.push({
      x: rawFlatPoints[i] ?? 0,
      y: rawFlatPoints[i + 1] ?? 0,
    });
  }

  // Single-click dot support (e.g., dotting an "i" or quick tap markers)
  if (pts.length <= 1) {
    const size = Math.max(8, Math.round(options.strokeWidth * 2));
    return {
      x: Math.round(origin.x),
      y: Math.round(origin.y),
      width: size,
      height: size,
      points: [0, 0, 0.2, 0.2],
    };
  }

  const smoothing = Math.max(0, Math.min(0.9, options.smoothing));
  let processed = pts;

  if (pts.length >= 3 && smoothing > 0.05) {
    // 1. Simplify noisy micro-segments first
    const rdpEpsilon = Math.max(0.5, (0.6 + smoothing * 2.2) * Math.max(0.75, Math.sqrt(options.strokeWidth / 3)));
    const simplified = simplifyPoints(pts, rdpEpsilon);
    // 2. Subdivide into silky curves via Chaikin corner-cutting
    const iterations = smoothing >= 0.45 ? 2 : 1;
    processed = chaikinSmooth(simplified, iterations);
    // 3. Mild final prune so very long strokes remain memory-compact
    if (processed.length > 360) {
      processed = simplifyPoints(processed, 0.45);
    }
  } else if (pts.length > 4) {
    processed = simplifyPoints(pts, 0.4);
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of processed) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const normalized: number[] = [];
  for (const p of processed) {
    normalized.push(
      Math.round((p.x - minX) * 10) / 10,
      Math.round((p.y - minY) * 10) / 10
    );
  }

  // Ensure at least 2 points even if stroke barely moved
  if (normalized.length < 4) {
    normalized.push(0.2, 0.2);
  }

  return {
    x: Math.round(origin.x + minX),
    y: Math.round(origin.y + minY),
    width: Math.max(8, Math.round(maxX - minX)),
    height: Math.max(8, Math.round(maxY - minY)),
    points: normalized,
  };
}
