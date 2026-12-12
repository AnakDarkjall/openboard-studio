import type { FreehandObject } from '@openboard/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { getLayerDisplayName } from '../components/workspace/LayersPanel';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { generateBoardSvg } from './exportImport';
import {
  buildVariableStrokeOutline,
  computeFreehandArrowhead,
  recognizeSmartInkShape,
  snapRulerEndpoint,
} from './smartInk';
import { createShapeObject, createStickyNote } from './templateObjects';

describe('Figma-Style Layers, Sticky Note Pro & Pen Pro Engine', () => {
  beforeEach(() => {
    useBoardDocumentStore.getState().loadBoardDocument('test-layers-pro', 'blank');
  });

  it('reorders layers relative to targets, toggles visibility/hide from SVG export, and supports undo', () => {
    const store = useBoardDocumentStore.getState();
    const s1 = createStickyNote({ id: 'stk-1', x: 0, y: 0, text: 'Bottom Note' });
    const s2 = createShapeObject({ id: 'shp-2', x: 100, y: 0, shapeKind: 'circle' });
    const s3 = createStickyNote({
      id: 'stk-3',
      x: 200,
      y: 0,
      text: 'Top Note',
      layerName: 'Hero Card',
    });
    store.addObject(s1);
    store.addObject(s2);
    store.addObject(s3);

    expect(getLayerDisplayName(s3)).toBe('Hero Card');
    expect(getLayerDisplayName(s1)).toBe('Bottom Note');

    // Drag bottom layer stk-1 above top layer stk-3
    useBoardDocumentStore.getState().reorderObjectRelative('stk-1', 'stk-3', 'above');
    const afterReorder = useBoardDocumentStore.getState().objects;
    expect(afterReorder['stk-1']!.zIndex).toBeGreaterThan(afterReorder['stk-3']!.zIndex);

    // Undo restores original zIndex ordering
    useBoardDocumentStore.getState().undo();
    const afterUndo = useBoardDocumentStore.getState().objects;
    expect(afterUndo['stk-3']!.zIndex).toBeGreaterThan(afterUndo['stk-1']!.zIndex);

    // Hide stk-3 -> auto-deselects and omits from SVG export
    useBoardDocumentStore.getState().setSelection(['stk-3']);
    useBoardDocumentStore.getState().setObjectsVisibility(['stk-3'], true);
    expect(useBoardDocumentStore.getState().objects['stk-3']!.hidden).toBe(true);
    expect(useBoardDocumentStore.getState().selectedIds).toEqual([]);

    const { svg } = generateBoardSvg(useBoardDocumentStore.getState().objects);
    expect(svg).toContain('Bottom Note');
    expect(svg).not.toContain('Top Note');
  });

  it('builds calligraphic/tapered outlines, arrowheads, Shift-ruler snaps, and recognizes Smart Ink shapes', () => {
    // 1. Variable-width Calligraphy polygon
    const wave: number[] = [];
    for (let i = 0; i <= 20; i += 1) {
      wave.push(i * 12, Math.sin(i * 0.4) * 40);
    }
    const calligOutline = buildVariableStrokeOutline(wave, 8, 'calligraphy');
    expect(calligOutline.length).toBeGreaterThan(wave.length);

    // 2. Freehand Arrowhead polyline
    const arrowPts = computeFreehandArrowhead(wave, 6);
    expect(arrowPts).toHaveLength(6);

    // 3. Shift-ruler 15° snap (angle ~43° snaps cleanly to 45°)
    const snapped = snapRulerEndpoint({ x: 0, y: 0 }, { x: 100, y: 94 });
    const deg = (Math.atan2(snapped.y, snapped.x) * 180) / Math.PI;
    expect(deg).toBeCloseTo(45, 1);

    // 4. Smart Ink: Straight line -> arrow when preferArrow is true
    const straight: number[] = [];
    for (let i = 0; i <= 15; i += 1) straight.push(i * 12, i * 6);
    const recArrow = recognizeSmartInkShape(
      straight,
      { x: 10, y: 10 },
      { preferArrow: true }
    );
    expect(recArrow?.shapeKind).toBe('arrow');

    // 5. Smart Ink: Hand-drawn circle -> circle
    const circlePts: number[] = [];
    for (let i = 0; i <= 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      circlePts.push(100 + Math.cos(a) * 60, 100 + Math.sin(a) * 58);
    }
    const recCircle = recognizeSmartInkShape(circlePts, { x: 0, y: 0 });
    expect(recCircle?.shapeKind).toBe('circle');
    expect(recCircle!.width).toBeGreaterThan(100);

    // 6. Smart Ink: Hand-drawn 4-corner box -> rounded-rectangle
    const rectPts: number[] = [
      0, 0, 60, 1, 120, 0, 180, 1,
      180, 50, 179, 100, 180, 140,
      120, 140, 60, 139, 0, 140,
      1, 90, 0, 40, 2, 2,
    ];
    const recRect = recognizeSmartInkShape(rectPts, { x: 50, y: 50 });
    expect(recRect?.shapeKind).toBe('rounded-rectangle');

    // 7. Smart Ink: Open wavy handwriting stays freehand (returns null)
    expect(recognizeSmartInkShape(wave, { x: 0, y: 0 })).toBeNull();
  });

  it('exports Sticky Note Pro styles/badges/checklists and Pen Pro calligraphy/neon/arrows to SVG', () => {
    const proSticky = createStickyNote({
      id: 'stk-pro',
      x: 40,
      y: 40,
      stickyShape: 'wide',
      stickyStyle: 'neon',
      fill: '#06b6d4',
      textColor: '#ffffff',
      fontFamily: 'Caveat, cursive',
      headerBadge: '🔥 Penting',
      tags: ['sprint1', 'ux'],
      reactions: { '👍': 3 },
      authorName: 'Yefan',
      showAuthor: true,
      text: '[ ] Draft konsep\n[x] Review desain',
    });
    expect(proSticky.width).toBe(272);
    expect(proSticky.height).toBe(164);

    const calligPoints = [0, 0, 40, 20, 90, 10, 140, 35];
    const calligStroke: FreehandObject = {
      id: 'draw-callig',
      type: 'freehand',
      mode: 'calligraphy',
      x: 340,
      y: 60,
      width: 140,
      height: 40,
      rotation: 0,
      opacity: 1,
      zIndex: 2,
      locked: false,
      groupId: null,
      frameId: null,
      points: calligPoints,
      outlinePoints: buildVariableStrokeOutline(calligPoints, 7, 'calligraphy'),
      stroke: '#4f46e5',
      strokeWidth: 7,
      endArrow: true,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    };

    const neonStroke: FreehandObject = {
      id: 'draw-neon',
      type: 'freehand',
      mode: 'neon',
      x: 340,
      y: 140,
      width: 140,
      height: 30,
      rotation: 0,
      opacity: 1,
      zIndex: 3,
      locked: false,
      groupId: null,
      frameId: null,
      points: [0, 0, 70, 25, 140, 5],
      stroke: '#06b6d4',
      glowColor: '#06b6d4',
      strokeWidth: 5,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    };

    const { svg } = generateBoardSvg({
      [proSticky.id]: proSticky,
      [calligStroke.id]: calligStroke,
      [neonStroke.id]: neonStroke,
    });

    // Sticky Pro assertions
    expect(svg).toContain('#0f172a');
    expect(svg).toContain('🔥 Penting');
    expect(svg).toContain('☐ Draft konsep');
    expect(svg).toContain('☑ Review desain');
    expect(svg).toContain('#sprint1');
    expect(svg).toContain('👍 3');
    expect(svg).toContain('— Yefan');

    // Pen Pro assertions (Calligraphy polygon + arrowhead + Neon filter & white core)
    expect(svg).toContain('<polygon points=');
    expect(svg).toContain('nglow-draw-neon');
    expect(svg).toContain('stroke="#ffffff"');
  });
});
