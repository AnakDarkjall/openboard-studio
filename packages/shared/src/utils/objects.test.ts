import { describe, expect, it } from 'vitest';
import type {
  BoardObject,
  ConnectorObject,
  FrameObject,
  ShapeObject,
} from '../types/objects';
import {
  boundsIntersect,
  computeConnectorGeometry,
  cullObjectsToBounds,
  findFrameContainedObjectIds,
  getObjectAnchors,
  getObjectBounds,
  getObjectsBounds,
  hitTestFreehandStroke,
  pointInBounds,
  resolveConnectorEndpoints,
} from './objects';

const makeShape = (id: string, x: number, y: number, w = 120, h = 80, rotation = 0): ShapeObject => ({
  id,
  type: 'shape',
  shapeKind: 'rectangle',
  x,
  y,
  width: w,
  height: h,
  rotation,
  opacity: 1,
  zIndex: 1,
  locked: false,
  groupId: null,
  frameId: null,
  fill: '#ffffff',
  stroke: '#334155',
  strokeWidth: 2,
  createdAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T00:00:00.000Z',
});

describe('Whiteboard Object & Connector Geometry', () => {
  it('computes accurate bounding boxes for shapes, rotated shapes, and union sets', () => {
    const boxA = makeShape('a', 0, 0, 100, 50);
    const boxB = makeShape('b', 200, 100, 100, 80);

    expect(getObjectBounds(boxA)).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 50 });
    expect(getObjectsBounds([boxA, boxB])).toEqual({
      minX: 0,
      minY: 0,
      maxX: 300,
      maxY: 180,
    });

    const rotated = makeShape('r', 0, 0, 100, 50, 90);
    const rotBounds = getObjectBounds(rotated);
    expect(rotBounds.minX).toBeCloseTo(-50, 5);
    expect(rotBounds.maxX).toBeCloseTo(0, 5);
    expect(rotBounds.minY).toBeCloseTo(0, 5);
    expect(rotBounds.maxY).toBeCloseTo(100, 5);
  });

  it('detects marquee AABB intersections accurately', () => {
    expect(
      boundsIntersect(
        { minX: 0, minY: 0, maxX: 100, maxY: 100 },
        { minX: 90, minY: 90, maxX: 150, maxY: 150 }
      )
    ).toBe(true);
    expect(
      boundsIntersect(
        { minX: 0, minY: 0, maxX: 100, maxY: 100 },
        { minX: 120, minY: 0, maxX: 200, maxY: 100 }
      )
    ).toBe(false);
  });

  it('resolves dynamic auto-attached connector endpoints as objects move', () => {
    const leftBox = makeShape('left', 0, 0, 100, 60);
    const rightBox = makeShape('right', 300, 0, 100, 60);
    const objects: Record<string, BoardObject> = {
      left: leftBox,
      right: rightBox,
    };

    const connector: ConnectorObject = {
      id: 'conn-1',
      type: 'connector',
      connectorKind: 'curved',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rotation: 0,
      opacity: 1,
      zIndex: 2,
      locked: false,
      groupId: null,
      frameId: null,
      start: { objectId: 'left', anchor: 'auto', x: 0, y: 0 },
      end: { objectId: 'right', anchor: 'auto', x: 0, y: 0 },
      stroke: '#4f46e5',
      strokeWidth: 2,
      startArrow: 'none',
      endArrow: 'filled-arrow',
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
    };

    const resolved1 = resolveConnectorEndpoints(connector, objects);
    expect(resolved1.startSide).toBe('right');
    expect(resolved1.endSide).toBe('left');
    expect(resolved1.start).toEqual({ x: 100, y: 30 });
    expect(resolved1.end).toEqual({ x: 300, y: 30 });

    // Move rightBox below leftBox — auto anchor should switch cleanly to bottom -> top
    objects.right = makeShape('right', 0, 260, 100, 60);
    const resolved2 = resolveConnectorEndpoints(connector, objects);
    expect(resolved2.startSide).toBe('bottom');
    expect(resolved2.endSide).toBe('top');
    expect(resolved2.start).toEqual({ x: 50, y: 60 });
    expect(resolved2.end).toEqual({ x: 50, y: 260 });
  });

  it('computes straight, elbow, and curved connector paths cleanly', () => {
    const resolved = {
      start: { x: 0, y: 0 },
      end: { x: 200, y: 120 },
      startSide: 'right' as const,
      endSide: 'left' as const,
    };

    const straight = computeConnectorGeometry(resolved, 'straight');
    expect(straight.points).toEqual([0, 0, 200, 120]);

    const elbow = computeConnectorGeometry(resolved, 'elbow');
    expect(elbow.points.length).toBeGreaterThanOrEqual(8);
    expect(elbow.points[0]).toBe(0);
    expect(elbow.points[elbow.points.length - 2]).toBe(200);

    const curved = computeConnectorGeometry(resolved, 'curved');
    expect(curved.points.length).toBe(50); // 25 sampled points * 2 coords
    expect(curved.points[0]).toBe(0);
    expect(curved.points[curved.points.length - 1]).toBe(120);
  });

  it('rotates anchor ports and detects freehand stroke eraser hits', () => {
    const anchors = getObjectAnchors(makeShape('s', 10, 20, 100, 40, 0));
    expect(anchors.top).toEqual({ x: 60, y: 20 });
    expect(anchors.bottom).toEqual({ x: 60, y: 60 });

    const points = [0, 0, 100, 0, 100, 100];
    expect(hitTestFreehandStroke({ x: 50, y: 5 }, 0, 0, points, 10)).toBe(true);
    expect(hitTestFreehandStroke({ x: 50, y: 40 }, 0, 0, points, 10)).toBe(false);
  });

  it('detects points in bounds and objects contained within a Frame', () => {
    const frame: FrameObject = {
      id: 'frm-1',
      type: 'frame',
      title: 'Slide 1',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      groupId: null,
      frameId: null,
      fill: '#ffffff',
      stroke: '#cbd5e1',
      createdAt: '2026-11-29T00:00:00.000Z',
      updatedAt: '2026-11-29T00:00:00.000Z',
    };

    const inside = makeShape('inside', 50, 50, 100, 80);
    const outside = makeShape('outside', 500, 50, 100, 80);
    const all: Record<string, BoardObject> = {
      [frame.id]: frame,
      [inside.id]: inside,
      [outside.id]: outside,
    };

    expect(pointInBounds({ x: 100, y: 100 }, getObjectBounds(frame))).toBe(true);
    expect(pointInBounds({ x: 450, y: 100 }, getObjectBounds(frame))).toBe(false);
    expect(findFrameContainedObjectIds(frame, all)).toEqual(['inside']);
  });

  it('culls 2,500+ large-board objects quickly while keeping pinned IDs mounted', () => {
    const list: BoardObject[] = [];
    const map: Record<string, BoardObject> = {};
    for (let i = 0; i < 2500; i += 1) {
      const col = i % 50;
      const row = Math.floor(i / 50);
      const item = makeShape(`stress-${i}`, col * 240, row * 180, 180, 120);
      list.push(item);
      map[item.id] = item;
    }

    const viewportBounds = { minX: 0, minY: 0, maxX: 1200, maxY: 800 };
    const pinned = new Set<string>(['stress-2499']);

    const t0 = Date.now();
    const visible = cullObjectsToBounds(list, viewportBounds, map, pinned);
    const elapsedMs = Date.now() - t0;

    // Only a small fraction of 2,500 objects intersect the viewport, plus pinned item
    expect(visible.length).toBeGreaterThan(15);
    expect(visible.length).toBeLessThan(80);
    expect(visible.some((o) => o.id === 'stress-2499')).toBe(true);
    expect(elapsedMs).toBeLessThan(80);
  });
});
