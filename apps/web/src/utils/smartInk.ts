import type { Point, ShapeKind } from '@openboard/shared';
import { simplifyPoints } from './strokeSmoothing';

export interface RecognizedSmartShape {
  shapeKind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/**
 * Generates a smooth closed variable-width ribbon polygon `[x0, y0, ...]` from a
 * stroke centerline. Supports:
 * - `'calligraphy'`: nib-angle (38°) + velocity-modulated brush stroke (thick downstrokes, crisp thin hairlines, tapered tips)
 * - `'tapered'`: organic fountain-pen pressure/velocity taper on start & finish
 */
export function buildVariableStrokeOutline(
  flatPoints: number[],
  baseWidth: number,
  variant: 'calligraphy' | 'tapered'
): number[] {
  const pts: Point[] = [];
  for (let i = 0; i < flatPoints.length - 1; i += 2) {
    const x = flatPoints[i] ?? 0;
    const y = flatPoints[i + 1] ?? 0;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev.x, y - prev.y) >= 0.4) {
      pts.push({ x, y });
    }
  }

  const rBase = Math.max(1, baseWidth * 0.55);
  if (pts.length === 0) return [];
  if (pts.length === 1) {
    // Crisp dot polygon
    const c = pts[0]!;
    const dot: number[] = [];
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * Math.PI * 2;
      dot.push(
        Math.round((c.x + Math.cos(a) * rBase) * 10) / 10,
        Math.round((c.y + Math.sin(a) * rBase) * 10) / 10
      );
    }
    return dot;
  }

  // Cumulative arc length for smooth entry/exit taper
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < pts.length; i += 1) {
    totalLen += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    cumLen.push(totalLen);
  }
  totalLen = Math.max(1, totalLen);

  // Calligraphic nib axis (~38 deg)
  const nibAngle = (38 * Math.PI) / 180;
  const nibCos = Math.cos(nibAngle);
  const nibSin = Math.sin(nibAngle);

  const leftSide: Point[] = [];
  const rightSide: Point[] = [];

  let smoothRadius = rBase * 0.5;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;

    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    // Left perpendicular normal
    const nx = -uy;
    const ny = ux;

    const segDist =
      i === 0
        ? Math.hypot(next.x - p.x, next.y - p.y)
        : Math.hypot(p.x - prev.x, p.y - prev.y);
    // Faster movement (larger spacing between points) -> slightly thinner ink
    const speedThin = Math.max(0.45, Math.min(1.15, 1.18 - segDist / 38));

    const progress = cumLen[i]! / totalLen;
    const taperIn = Math.min(1, progress / Math.min(0.14, 18 / totalLen));
    const taperOut = Math.min(1, (1 - progress) / Math.min(0.22, 26 / totalLen));
    const endTaper = Math.max(0.16, Math.min(taperIn, taperOut));

    let targetRadius: number;
    if (variant === 'calligraphy') {
      // Cross product between stroke direction & nib axis -> thin along nib, thick perpendicular!
      const cross = Math.abs(ux * nibSin - uy * nibCos);
      const nibFactor = 0.28 + 0.92 * cross;
      targetRadius = rBase * 1.25 * nibFactor * speedThin * endTaper;
    } else {
      targetRadius = rBase * speedThin * endTaper;
    }

    smoothRadius = i === 0 ? targetRadius : smoothRadius * 0.55 + targetRadius * 0.45;
    const r = Math.max(0.45, smoothRadius);

    leftSide.push({ x: p.x + nx * r, y: p.y + ny * r });
    rightSide.push({ x: p.x - nx * r, y: p.y - ny * r });
  }

  // Round start & end caps for crisp ink tips
  const startCap: Point[] = [];
  const endCap: Point[] = [];
  const pStart = pts[0]!;
  const pEnd = pts[pts.length - 1]!;
  const startR = Math.hypot(leftSide[0]!.x - pStart.x, leftSide[0]!.y - pStart.y);
  const endR = Math.hypot(
    leftSide[leftSide.length - 1]!.x - pEnd.x,
    leftSide[leftSide.length - 1]!.y - pEnd.y
  );
  const startAngle = Math.atan2(
    rightSide[0]!.y - pStart.y,
    rightSide[0]!.x - pStart.x
  );
  for (let k = 1; k <= 3; k += 1) {
    const a = startAngle + (k / 4) * Math.PI;
    startCap.push({
      x: pStart.x + Math.cos(a) * startR,
      y: pStart.y + Math.sin(a) * startR,
    });
  }
  const endAngle = Math.atan2(
    leftSide[leftSide.length - 1]!.y - pEnd.y,
    leftSide[leftSide.length - 1]!.x - pEnd.x
  );
  for (let k = 1; k <= 3; k += 1) {
    const a = endAngle + (k / 4) * Math.PI;
    endCap.push({
      x: pEnd.x + Math.cos(a) * endR,
      y: pEnd.y + Math.sin(a) * endR,
    });
  }

  const polygon = [...leftSide, ...endCap, ...rightSide.reverse(), ...startCap];
  const flat: number[] = [];
  for (const pt of polygon) {
    flat.push(Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10);
  }
  return flat;
}

/**
 * Computes crisp chevron arrowhead polyline `[wing1X, wing1Y, tipX, tipY, wing2X, wing2Y]`
 * tangent to the end of a freehand stroke.
 */
export function computeFreehandArrowhead(
  flatPoints: number[],
  strokeWidth: number
): number[] | null {
  if (flatPoints.length < 4) return null;
  const tipX = flatPoints[flatPoints.length - 2] ?? 0;
  const tipY = flatPoints[flatPoints.length - 1] ?? 0;

  // Walk backwards at least 14px to get a stable tangent direction free of release jitter
  const lookback = Math.max(14, strokeWidth * 3.2);
  let refX = flatPoints[0] ?? 0;
  let refY = flatPoints[1] ?? 0;
  for (let i = flatPoints.length - 4; i >= 0; i -= 2) {
    const px = flatPoints[i] ?? 0;
    const py = flatPoints[i + 1] ?? 0;
    refX = px;
    refY = py;
    if (Math.hypot(tipX - px, tipY - py) >= lookback) {
      break;
    }
  }

  const dx = tipX - refX;
  const dy = tipY - refY;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return null;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.max(11, Math.min(34, strokeWidth * 3.4 + 6));
  const spread = 0.48; // ~27.5 degrees

  const x1 = tipX - Math.cos(angle - spread) * headLen;
  const y1 = tipY - Math.sin(angle - spread) * headLen;
  const x2 = tipX - Math.cos(angle + spread) * headLen;
  const y2 = tipY - Math.sin(angle + spread) * headLen;

  return [
    Math.round(x1 * 10) / 10,
    Math.round(y1 * 10) / 10,
    Math.round(tipX * 10) / 10,
    Math.round(tipY * 10) / 10,
    Math.round(x2 * 10) / 10,
    Math.round(y2 * 10) / 10,
  ];
}

/**
 * Snaps a straight-line drag endpoint to clean 15° increments (Shift-draw ruler mode).
 */
export function snapRulerEndpoint(origin: Point, current: Point): Point {
  const dx = current.x - origin.x;
  const dy = current.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return current;
  const step = Math.PI / 12; // 15 deg
  const snappedAngle = Math.round(Math.atan2(dy, dx) / step) * step;
  return {
    x: origin.x + Math.cos(snappedAngle) * dist,
    y: origin.y + Math.sin(snappedAngle) * dist,
  };
}

/**
 * Geometric Smart Ink classifier: converts hand-drawn rough lines, arrows, circles,
 * ellipses, rectangles, diamonds, and triangles into crisp vector ShapeObjects while
 * leaving handwriting and free squiggles untouched.
 */
export function recognizeSmartInkShape(
  flatLocalPoints: number[],
  worldOrigin: Point,
  options: { preferArrow?: boolean } = {}
): RecognizedSmartShape | null {
  const pts: Point[] = [];
  for (let i = 0; i < flatLocalPoints.length - 1; i += 2) {
    pts.push({
      x: worldOrigin.x + (flatLocalPoints[i] ?? 0),
      y: worldOrigin.y + (flatLocalPoints[i + 1] ?? 0),
    });
  }
  if (pts.length < 4) return null;

  let pathLen = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]!;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
    }
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  if (pathLen < 36 || diag < 28) return null;

  const start = pts[0]!;
  const end = pts[pts.length - 1]!;
  const chordLen = Math.hypot(end.x - start.x, end.y - start.y);

  // 1. Straight Line / Arrow check
  if (chordLen >= 36 && pathLen / chordLen <= 1.09) {
    let maxPerp = 0;
    const vx = (end.x - start.x) / chordLen;
    const vy = (end.y - start.y) / chordLen;
    for (const p of pts) {
      const perp = Math.abs((p.x - start.x) * vy - (p.y - start.y) * vx);
      if (perp > maxPerp) maxPerp = perp;
    }
    if (maxPerp <= Math.max(10, chordLen * 0.075)) {
      const h = 6;
      const rad = Math.atan2(end.y - start.y, end.x - start.x);
      const deg = Math.round(((rad * 180) / Math.PI) * 10) / 10;
      return {
        shapeKind: options.preferArrow ? 'arrow' : 'line',
        x: Math.round(start.x + (h / 2) * Math.sin(rad)),
        y: Math.round(start.y - (h / 2) * Math.cos(rad)),
        width: Math.max(24, Math.round(chordLen)),
        height: h,
        rotation: deg,
      };
    }
  }

  // 2. Closed shape recognition (requires near-closed loop & decent area)
  const closeThreshold = Math.max(28, diag * 0.3);
  const isClosed = chordLen <= closeThreshold && bboxW >= 28 && bboxH >= 28;
  if (!isClosed || pathLen < 90) return null;

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = bboxW / 2;
  const ry = bboxH / 2;

  // Test Polygon corners first via RDP simplification on the closed contour
  const closedContour = [...pts.slice(0, -1), pts[0]!];
  const simplified = simplifyPoints(closedContour, Math.max(10, diag * 0.085));
  // Drop duplicate closing endpoint
  const vertices =
    simplified.length > 1 &&
    Math.hypot(
      simplified[0]!.x - simplified[simplified.length - 1]!.x,
      simplified[0]!.y - simplified[simplified.length - 1]!.y
    ) <= closeThreshold
      ? simplified.slice(0, -1)
      : simplified;

  // Compute ellipse radial fit error (0 = exact ellipse/circle)
  let radialErrSqSum = 0;
  let totalAngleSweep = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]!;
    const nx = (p.x - cx) / Math.max(1, rx);
    const ny = (p.y - cy) / Math.max(1, ry);
    const normR = Math.hypot(nx, ny);
    radialErrSqSum += (normR - 1) ** 2;
    if (i > 0) {
      const a0 = Math.atan2(pts[i - 1]!.y - cy, pts[i - 1]!.x - cx);
      const a1 = Math.atan2(p.y - cy, p.x - cx);
      let dA = a1 - a0;
      while (dA > Math.PI) dA -= Math.PI * 2;
      while (dA < -Math.PI) dA += Math.PI * 2;
      totalAngleSweep += dA;
    }
  }
  const rmsRadialErr = Math.sqrt(radialErrSqSum / pts.length);

  // Measure rectangular perimeter fit (distance of points to nearest bbox edge)
  let rectErrSum = 0;
  for (const p of pts) {
    const dEdge = Math.min(
      Math.abs(p.x - minX),
      Math.abs(p.x - maxX),
      Math.abs(p.y - minY),
      Math.abs(p.y - maxY)
    );
    rectErrSum += dEdge;
  }
  const avgRectErr = rectErrSum / pts.length / Math.max(1, Math.min(bboxW, bboxH));

  // Triangle (3 crisp corners)
  if (vertices.length === 3 && rmsRadialErr > 0.14) {
    return {
      shapeKind: 'triangle',
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(bboxW),
      height: Math.round(bboxH),
      rotation: 0,
    };
  }

  // Rectangle / Diamond (4 corners & better fit than circle)
  if (vertices.length === 4 && avgRectErr < 0.14 && avgRectErr < rmsRadialErr * 0.9) {
    // Check if vertices sit near edge midpoints -> Diamond!
    let diamondHits = 0;
    for (const v of vertices) {
      const nearMidX = Math.abs(v.x - cx) < bboxW * 0.22;
      const nearMidY = Math.abs(v.y - cy) < bboxH * 0.22;
      if (nearMidX || nearMidY) diamondHits += 1;
    }
    return {
      shapeKind: diamondHits >= 3 ? 'diamond' : 'rounded-rectangle',
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(bboxW),
      height: Math.round(bboxH),
      rotation: 0,
    };
  }

  // Circle / Ellipse (clean radial curve sweeping ~360 deg)
  if (rmsRadialErr < 0.23 && Math.abs(totalAngleSweep) >= Math.PI * 1.45) {
    const aspect = bboxW / Math.max(1, bboxH);
    const isCircle = aspect >= 0.78 && aspect <= 1.28;
    const size = Math.round((bboxW + bboxH) / 2);
    return {
      shapeKind: isCircle ? 'circle' : 'ellipse',
      x: isCircle ? Math.round(cx - size / 2) : Math.round(minX),
      y: isCircle ? Math.round(cy - size / 2) : Math.round(minY),
      width: isCircle ? size : Math.round(bboxW),
      height: isCircle ? size : Math.round(bboxH),
      rotation: 0,
    };
  }

  // Fallback check for 4-corner hand-drawn box with slightly softer corners
  if (avgRectErr < 0.11 && Math.abs(totalAngleSweep) >= Math.PI * 1.45) {
    return {
      shapeKind: 'rounded-rectangle',
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(bboxW),
      height: Math.round(bboxH),
      rotation: 0,
    };
  }

  return null;
}
