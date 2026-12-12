import type { Bounds, Point } from '../types/canvas';
import type {
  AnchorSide,
  BoardObject,
  ConnectorKind,
  ConnectorLineStyle,
  ConnectorObject,
} from '../types/objects';

/**
 * Rotate a point around a given pivot by angleDeg degrees.
 */
export function rotatePointAround(
  point: Point,
  pivot: Point,
  angleDeg: number
): Point {
  if (Math.abs(angleDeg) < 0.001) {
    return point;
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
}

/**
 * Compute world-space axis-aligned bounding box for any board object.
 */
export function getObjectBounds(
  obj: BoardObject,
  allObjects?: Record<string, BoardObject>
): Bounds {
  if (obj.type === 'connector') {
    const resolved = resolveConnectorEndpoints(obj, allObjects ?? {});
    const xs = [resolved.start.x, resolved.end.x];
    const ys = [resolved.start.y, resolved.end.y];
    if (obj.controlPoint) {
      xs.push(obj.controlPoint.x);
      ys.push(obj.controlPoint.y);
    }
    const pad = Math.max(12, obj.strokeWidth * 4);
    return {
      minX: Math.min(...xs) - pad,
      minY: Math.min(...ys) - pad,
      maxX: Math.max(...xs) + pad,
      maxY: Math.max(...ys) + pad,
    };
  }

  if (obj.type === 'freehand' && obj.points.length >= 2) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < obj.points.length - 1; i += 2) {
      const px = obj.x + (obj.points[i] ?? 0);
      const py = obj.y + (obj.points[i + 1] ?? 0);
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const pad = Math.max(4, obj.strokeWidth / 2);
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
    };
  }

  // Standard rectangular object bounds (rotated corners if rotated)
  const w = Math.max(1, obj.width);
  const h = Math.max(1, obj.height);
  if (Math.abs(obj.rotation) < 0.01) {
    return {
      minX: obj.x,
      minY: obj.y,
      maxX: obj.x + w,
      maxY: obj.y + h,
    };
  }

  const pivot: Point = { x: obj.x, y: obj.y };
  const corners: Point[] = [
    { x: obj.x, y: obj.y },
    { x: obj.x + w, y: obj.y },
    { x: obj.x + w, y: obj.y + h },
    { x: obj.x, y: obj.y + h },
  ].map((pt) => rotatePointAround(pt, pivot, obj.rotation));

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Compute union bounding box across an array of board objects.
 */
export function getObjectsBounds(
  objects: BoardObject[],
  allObjectsMap?: Record<string, BoardObject>
): Bounds | null {
  if (objects.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const obj of objects) {
    const b = getObjectBounds(obj, allObjectsMap);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  if (!Number.isFinite(minX)) {
    return null;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Check if a point lies strictly inside a bounding box.
 */
export function pointInBounds(point: Point, bounds: Bounds): boolean {
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  );
}

/**
 * Find all non-frame object IDs whose geometric center lies inside a given Frame's bounds.
 * Used when dragging or nudging a frame so contained objects travel seamlessly with it.
 */
export function findFrameContainedObjectIds(
  frame: BoardObject,
  objects: Record<string, BoardObject>
): string[] {
  if (frame.type !== 'frame') return [];
  const frameBounds = getObjectBounds(frame, objects);
  const contained: string[] = [];

  for (const obj of Object.values(objects)) {
    if (obj.id === frame.id || obj.type === 'frame' || obj.type === 'connector') {
      continue;
    }
    const b = getObjectBounds(obj, objects);
    const center: Point = {
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    };
    if (pointInBounds(center, frameBounds)) {
      contained.push(obj.id);
    }
  }
  return contained;
}

/**
 * Fast AABB intersection check (used for marquee multi-selection).
 */
export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY
  );
}

/**
 * Shortest Euclidean distance from a point to a line segment [a, b].
 * Used for freehand eraser hit-testing.
 */
export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Check whether a world point hits a freehand stroke polyline within `radius`.
 */
export function hitTestFreehandStroke(
  point: Point,
  strokeX: number,
  strokeY: number,
  points: number[],
  radius: number
): boolean {
  if (points.length < 2) {
    return false;
  }
  if (points.length === 2) {
    return (
      Math.hypot(point.x - (strokeX + (points[0] ?? 0)), point.y - (strokeY + (points[1] ?? 0))) <=
      radius
    );
  }
  for (let i = 0; i < points.length - 3; i += 2) {
    const a: Point = {
      x: strokeX + (points[i] ?? 0),
      y: strokeY + (points[i + 1] ?? 0),
    };
    const b: Point = {
      x: strokeX + (points[i + 2] ?? 0),
      y: strokeY + (points[i + 3] ?? 0),
    };
    if (pointToSegmentDistance(point, a, b) <= radius) {
      return true;
    }
  }
  return false;
}

/**
 * Return the 4 cardinal anchor points (top, right, bottom, left) + center
 * of a connectable board object in world space, respecting rotation.
 */
export function getObjectAnchors(obj: BoardObject): Record<Exclude<AnchorSide, 'auto'>, Point> {
  const w = Math.max(1, obj.width);
  const h = Math.max(1, obj.height);
  const pivot: Point = { x: obj.x, y: obj.y };

  return {
    top: rotatePointAround({ x: obj.x + w / 2, y: obj.y }, pivot, obj.rotation),
    right: rotatePointAround({ x: obj.x + w, y: obj.y + h / 2 }, pivot, obj.rotation),
    bottom: rotatePointAround({ x: obj.x + w / 2, y: obj.y + h }, pivot, obj.rotation),
    left: rotatePointAround({ x: obj.x, y: obj.y + h / 2 }, pivot, obj.rotation),
    center: rotatePointAround({ x: obj.x + w / 2, y: obj.y + h / 2 }, pivot, obj.rotation),
  };
}

/**
 * Choose the cardinal anchor on `obj` facing closest toward `targetPoint`.
 */
export function findNearestAnchor(
  obj: BoardObject,
  targetPoint: Point
): { anchor: Exclude<AnchorSide, 'auto' | 'center'>; point: Point } {
  const anchors = getObjectAnchors(obj);
  const sides: Exclude<AnchorSide, 'auto' | 'center'>[] = [
    'top',
    'right',
    'bottom',
    'left',
  ];
  let bestSide: Exclude<AnchorSide, 'auto' | 'center'> = 'right';
  let bestDist = Number.POSITIVE_INFINITY;

  for (const side of sides) {
    const pt = anchors[side];
    const dist = Math.hypot(pt.x - targetPoint.x, pt.y - targetPoint.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestSide = side;
    }
  }
  return { anchor: bestSide, point: anchors[bestSide] };
}

export interface ResolvedConnectorEndpoints {
  start: Point;
  end: Point;
  startSide: Exclude<AnchorSide, 'auto' | 'center'>;
  endSide: Exclude<AnchorSide, 'auto' | 'center'>;
}

/**
 * Dynamically resolve live world coordinates for a connector's endpoints
 * using attached object geometry (or fallback manual coordinates).
 */
export function resolveConnectorEndpoints(
  connector: ConnectorObject,
  objects: Record<string, BoardObject>
): ResolvedConnectorEndpoints {
  const startObj = connector.start.objectId
    ? objects[connector.start.objectId] ?? null
    : null;
  const endObj = connector.end.objectId
    ? objects[connector.end.objectId] ?? null
    : null;

  const startRef = startObj
    ? getObjectAnchors(startObj).center
    : { x: connector.start.x, y: connector.start.y };
  const endRef = endObj
    ? getObjectAnchors(endObj).center
    : { x: connector.end.x, y: connector.end.y };

  let startPoint: Point = { x: connector.start.x, y: connector.start.y };
  let startSide: Exclude<AnchorSide, 'auto' | 'center'> =
    Math.abs(endRef.x - startRef.x) >= Math.abs(endRef.y - startRef.y)
      ? endRef.x >= startRef.x
        ? 'right'
        : 'left'
      : endRef.y >= startRef.y
        ? 'bottom'
        : 'top';

  if (startObj) {
    if (connector.start.anchor === 'auto') {
      const nearest = findNearestAnchor(startObj, endRef);
      startPoint = nearest.point;
      startSide = nearest.anchor;
    } else {
      const anchors = getObjectAnchors(startObj);
      startPoint = anchors[connector.start.anchor];
      if (connector.start.anchor !== 'center') {
        startSide = connector.start.anchor;
      }
    }
  }

  let endPoint: Point = { x: connector.end.x, y: connector.end.y };
  let endSide: Exclude<AnchorSide, 'auto' | 'center'> =
    Math.abs(startPoint.x - endRef.x) >= Math.abs(startPoint.y - endRef.y)
      ? startPoint.x >= endRef.x
        ? 'right'
        : 'left'
      : startPoint.y >= endRef.y
        ? 'bottom'
        : 'top';

  if (endObj) {
    if (connector.end.anchor === 'auto') {
      const nearest = findNearestAnchor(endObj, startPoint);
      endPoint = nearest.point;
      endSide = nearest.anchor;
    } else {
      const anchors = getObjectAnchors(endObj);
      endPoint = anchors[connector.end.anchor];
      if (connector.end.anchor !== 'center') {
        endSide = connector.end.anchor;
      }
    }
  }

  return { start: startPoint, end: endPoint, startSide, endSide };
}

function sideNormal(side: Exclude<AnchorSide, 'auto' | 'center'>): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

export interface ConnectorRouteGeometry {
  kind: ConnectorKind;
  /** Polyline points [x0, y0, x1, y1, ...] (sampled for curves so hit-test & rendering match) */
  points: number[];
  /** Midpoint for optional connector label placement */
  midpoint: Point;
  /** Outgoing tangent angle in radians at start */
  startAngle: number;
  /** Incoming tangent angle in radians pointing INTO end */
  endAngle: number;
}

export interface ConnectorRouteOptions {
  controlPoint?: Point | null;
  curveStrength?: number;
}

/**
 * Resolves a connector's lineStyle into a Konva/SVG stroke dash array.
 */
export function resolveConnectorDash(
  lineStyle: ConnectorLineStyle | undefined,
  strokeWidth: number,
  customDash?: number[]
): number[] | undefined {
  const sw = Math.max(1.5, strokeWidth);
  switch (lineStyle ?? 'solid') {
    case 'dashed':
      return [Math.round(sw * 4.2), Math.round(sw * 2.8)];
    case 'dotted':
      return [Math.max(1.5, Math.round(sw * 0.9)), Math.round(sw * 2.4)];
    case 'dash-dot':
      return [
        Math.round(sw * 4.5),
        Math.round(sw * 2.2),
        Math.max(1.5, Math.round(sw * 1)),
        Math.round(sw * 2.2),
      ];
    case 'custom': {
      const valid = (customDash ?? []).filter(
        (n) => typeof n === 'number' && Number.isFinite(n) && n > 0
      );
      return valid.length >= 2 ? valid : [12, 6];
    }
    case 'solid':
    default:
      return undefined;
  }
}

/**
 * Computes a perpendicular parallel offset polyline (used for `double` connectors).
 */
export function offsetPolyline(flatPoints: number[], offsetPx: number): number[] {
  const nPts = Math.floor(flatPoints.length / 2);
  if (nPts < 2 || Math.abs(offsetPx) < 0.01) return flatPoints;

  const out: number[] = [];
  for (let i = 0; i < nPts; i += 1) {
    const x = flatPoints[i * 2] ?? 0;
    const y = flatPoints[i * 2 + 1] ?? 0;

    let nx = 0;
    let ny = 0;
    if (i > 0) {
      const dx = x - (flatPoints[(i - 1) * 2] ?? 0);
      const dy = y - (flatPoints[(i - 1) * 2 + 1] ?? 0);
      const len = Math.hypot(dx, dy);
      if (len > 1e-4) {
        nx += -dy / len;
        ny += dx / len;
      }
    }
    if (i < nPts - 1) {
      const dx = (flatPoints[(i + 1) * 2] ?? 0) - x;
      const dy = (flatPoints[(i + 1) * 2 + 1] ?? 0) - y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-4) {
        nx += -dy / len;
        ny += dx / len;
      }
    }
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      out.push(x + (nx / nLen) * offsetPx, y + (ny / nLen) * offsetPx);
    } else {
      out.push(x, y);
    }
  }
  return out;
}

/** Rounds sharp polyline corners into smooth circular arcs (for `rounded-elbow`). */
function roundPolylineCorners(vertices: Point[], maxRadius: number): Point[] {
  if (vertices.length <= 2 || maxRadius <= 0.5) return vertices;
  const out: Point[] = [vertices[0]!];
  const arcSteps = 5;

  for (let i = 1; i < vertices.length - 1; i += 1) {
    const prev = vertices[i - 1]!;
    const curr = vertices[i]!;
    const next = vertices[i + 1]!;

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const d1 = Math.hypot(v1x, v1y);
    const d2 = Math.hypot(v2x, v2y);

    if (d1 < 2 || d2 < 2) {
      out.push(curr);
      continue;
    }

    const r = Math.min(maxRadius, d1 * 0.45, d2 * 0.45);
    const pStart: Point = {
      x: curr.x + (v1x / d1) * r,
      y: curr.y + (v1y / d1) * r,
    };
    const pEnd: Point = {
      x: curr.x + (v2x / d2) * r,
      y: curr.y + (v2y / d2) * r,
    };

    // Quadratic Bezier corner approximation (smooth tangent entry & exit!)
    for (let s = 0; s <= arcSteps; s += 1) {
      const t = s / arcSteps;
      const mt = 1 - t;
      out.push({
        x: mt * mt * pStart.x + 2 * mt * t * curr.x + t * t * pEnd.x,
        y: mt * mt * pStart.y + 2 * mt * t * curr.y + t * t * pEnd.y,
      });
    }
  }

  out.push(vertices[vertices.length - 1]!);
  return out;
}

/**
 * Compute straight, orthogonal elbow, rounded-elbow, double, or smooth curved
 * connector geometry — with full support for custom user-dragged bend points!
 */
export function computeConnectorGeometry(
  resolved: ResolvedConnectorEndpoints,
  kind: ConnectorKind,
  options?: ConnectorRouteOptions
): ConnectorRouteGeometry {
  const { start, end, startSide, endSide } = resolved;
  const controlPoint = options?.controlPoint ?? null;
  const curveStrength = Math.max(0.25, Math.min(2.2, options?.curveStrength ?? 1));

  // If user dragged a custom bend control point on straight / curved / double,
  // route a smooth quadratic Bezier passing DIRECTLY through controlPoint at t = 0.5!
  if (
    controlPoint &&
    (kind === 'straight' || kind === 'curved' || kind === 'double')
  ) {
    const qCtrl: Point = {
      x: 2 * controlPoint.x - 0.5 * (start.x + end.x),
      y: 2 * controlPoint.y - 0.5 * (start.y + end.y),
    };
    const segments = 24;
    const flat: number[] = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const mt = 1 - t;
      flat.push(
        mt * mt * start.x + 2 * mt * t * qCtrl.x + t * t * end.x,
        mt * mt * start.y + 2 * mt * t * qCtrl.y + t * t * end.y
      );
    }
    const pAfterStart: Point = { x: flat[2] ?? qCtrl.x, y: flat[3] ?? qCtrl.y };
    const pBeforeEnd: Point = {
      x: flat[flat.length - 4] ?? qCtrl.x,
      y: flat[flat.length - 3] ?? qCtrl.y,
    };
    return {
      kind,
      points: flat,
      midpoint: { x: controlPoint.x, y: controlPoint.y },
      startAngle: Math.atan2(start.y - pAfterStart.y, start.x - pAfterStart.x),
      endAngle: Math.atan2(end.y - pBeforeEnd.y, end.x - pBeforeEnd.x),
    };
  }

  if (kind === 'straight' || kind === 'double') {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    return {
      kind,
      points: [start.x, start.y, end.x, end.y],
      midpoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      startAngle: angle + Math.PI,
      endAngle: angle,
    };
  }

  if (kind === 'elbow' || kind === 'rounded-elbow') {
    const stub = 26;
    const n1 = sideNormal(startSide);
    const n2 = sideNormal(endSide);
    const p1: Point = { x: start.x + n1.x * stub, y: start.y + n1.y * stub };
    const p2: Point = { x: end.x + n2.x * stub, y: end.y + n2.y * stub };

    const horizontalStart = startSide === 'left' || startSide === 'right';
    const horizontalEnd = endSide === 'left' || endSide === 'right';

    const rawVertices: Point[] = [start, p1];

    if (horizontalStart && horizontalEnd) {
      const midX = controlPoint ? controlPoint.x : (p1.x + p2.x) / 2;
      rawVertices.push({ x: midX, y: p1.y }, { x: midX, y: p2.y });
    } else if (!horizontalStart && !horizontalEnd) {
      const midY = controlPoint ? controlPoint.y : (p1.y + p2.y) / 2;
      rawVertices.push({ x: p1.x, y: midY }, { x: p2.x, y: midY });
    } else if (horizontalStart) {
      if (controlPoint) {
        rawVertices.push(
          { x: controlPoint.x, y: p1.y },
          { x: controlPoint.x, y: controlPoint.y },
          { x: p2.x, y: controlPoint.y }
        );
      } else {
        rawVertices.push({ x: p2.x, y: p1.y });
      }
    } else {
      if (controlPoint) {
        rawVertices.push(
          { x: p1.x, y: controlPoint.y },
          { x: controlPoint.x, y: controlPoint.y },
          { x: controlPoint.x, y: p2.y }
        );
      } else {
        rawVertices.push({ x: p1.x, y: p2.y });
      }
    }

    rawVertices.push(p2, end);

    const finalVertices =
      kind === 'rounded-elbow'
        ? roundPolylineCorners(rawVertices, 18 * curveStrength)
        : rawVertices;

    const flat: number[] = [];
    for (const v of finalVertices) {
      flat.push(v.x, v.y);
    }

    const midIndex = Math.floor(rawVertices.length / 2);
    const prevMid = rawVertices[Math.max(0, midIndex - 1)] ?? start;
    const nextMid = rawVertices[midIndex] ?? end;
    const midpoint: Point = controlPoint
      ? { x: controlPoint.x, y: controlPoint.y }
      : { x: (prevMid.x + nextMid.x) / 2, y: (prevMid.y + nextMid.y) / 2 };

    const prevEnd = finalVertices[finalVertices.length - 2] ?? start;
    const afterStart = finalVertices[1] ?? end;

    return {
      kind,
      points: flat,
      midpoint,
      startAngle: Math.atan2(start.y - afterStart.y, start.x - afterStart.x),
      endAngle: Math.atan2(end.y - prevEnd.y, end.x - prevEnd.x),
    };
  }

  // Smooth cubic Bezier curve sampled into crisp polyline points
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const handle = Math.min(240, Math.max(40, dist * 0.42 * curveStrength));
  const n1 = sideNormal(startSide);
  const n2 = sideNormal(endSide);
  const c1: Point = { x: start.x + n1.x * handle, y: start.y + n1.y * handle };
  const c2: Point = { x: end.x + n2.x * handle, y: end.y + n2.y * handle };

  const segments = 24;
  const flat: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const mt = 1 - t;
    const x =
      mt * mt * mt * start.x +
      3 * mt * mt * t * c1.x +
      3 * mt * t * t * c2.x +
      t * t * t * end.x;
    const y =
      mt * mt * mt * start.y +
      3 * mt * mt * t * c1.y +
      3 * mt * t * t * c2.y +
      t * t * t * end.y;
    flat.push(x, y);
  }

  const midIdx = (segments / 2) * 2;
  const midpoint: Point = {
    x: flat[midIdx] ?? (start.x + end.x) / 2,
    y: flat[midIdx + 1] ?? (start.y + end.y) / 2,
  };

  const pBeforeEnd: Point = {
    x: flat[flat.length - 4] ?? c2.x,
    y: flat[flat.length - 3] ?? c2.y,
  };
  const pAfterStart: Point = {
    x: flat[2] ?? c1.x,
    y: flat[3] ?? c1.y,
  };

  return {
    kind,
    points: flat,
    midpoint,
    startAngle: Math.atan2(start.y - pAfterStart.y, start.x - pAfterStart.x),
    endAngle: Math.atan2(end.y - pBeforeEnd.y, end.x - pBeforeEnd.x),
  };
}

/**
 * Spatial viewport culling: filters a sorted object list down to objects intersecting
 * the padded visible world bounds, while always preserving pinned IDs (e.g. active selection,
 * dragged items, or edited objects) so transforms and connectors stay intact.
 */
export function cullObjectsToBounds<T extends BoardObject>(
  list: readonly T[],
  visibleBounds: Bounds,
  allObjects: Record<string, BoardObject>,
  pinnedIds?: ReadonlySet<string>
): T[] {
  if (list.length === 0) return [];
  const result: T[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const obj = list[i]!;
    if (pinnedIds?.has(obj.id)) {
      result.push(obj);
      continue;
    }
    const b = getObjectBounds(obj, allObjects);
    if (boundsIntersect(b, visibleBounds)) {
      result.push(obj);
    }
  }
  return result;
}
