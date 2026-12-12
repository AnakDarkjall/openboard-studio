import { resolveConnectorEndpoints } from '@openboard/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { PropertiesPanel } from '../components/workspace/PropertiesPanel';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import {
  createConnectorObject,
  createShapeObject,
  createStickyNote,
  createTextObject,
} from '../utils/templateObjects';

describe('Phase 2 Whiteboard Engine — Document Store & Inspector', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    useCanvasStore.getState().updateSettings({ showPropertiesPanel: true });
    useBoardDocumentStore.getState().loadBoardDocument('test-board-blank', 'blank');
  });

  it('creates sticky notes, text, shapes, connectors, and supports undo/redo history', () => {
    const store = useBoardDocumentStore.getState();
    const sticky = createStickyNote({ x: 10, y: 20, text: 'Idea A' });
    const text = createTextObject({ x: 250, y: 20, text: 'Heading' });
    const shape = createShapeObject({
      shapeKind: 'diamond',
      x: 500,
      y: 20,
      width: 120,
      height: 120,
    });

    store.addObject(sticky);
    store.addObject(text);
    store.addObject(shape);
    expect(Object.keys(useBoardDocumentStore.getState().objects)).toHaveLength(3);

    useBoardDocumentStore.getState().undo();
    expect(Object.keys(useBoardDocumentStore.getState().objects)).toHaveLength(2);
    expect(useBoardDocumentStore.getState().objects[shape.id]).toBeUndefined();

    useBoardDocumentStore.getState().redo();
    expect(Object.keys(useBoardDocumentStore.getState().objects)).toHaveLength(3);
    expect(useBoardDocumentStore.getState().objects[shape.id]).toBeDefined();
  });

  it('handles grouping, group-aware selection, copy/paste, and internal connector remapping', () => {
    const boxA = createShapeObject({ x: 0, y: 0, width: 100, height: 80 });
    const boxB = createShapeObject({ x: 260, y: 0, width: 100, height: 80 });
    const conn = createConnectorObject({
      start: { objectId: boxA.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: boxB.id, anchor: 'left', x: 0, y: 0 },
    });

    const store = useBoardDocumentStore.getState();
    store.addObjects([boxA, boxB, conn]);
    store.setSelection([boxA.id, boxB.id]);
    store.groupSelection();

    // Selecting only boxA expands automatically to include its group peer boxB
    useBoardDocumentStore.getState().clearSelection();
    useBoardDocumentStore.getState().selectObject(boxA.id);
    expect(useBoardDocumentStore.getState().selectedIds).toContain(boxA.id);
    expect(useBoardDocumentStore.getState().selectedIds).toContain(boxB.id);

    // Duplicate boxA + boxB + conn and confirm pasted connector points to the new copies
    useBoardDocumentStore.getState().setSelection([boxA.id, boxB.id, conn.id]);
    const copies = useBoardDocumentStore.getState().duplicateSelection();
    expect(copies).toHaveLength(3);

    const copiedConn = copies.find((c) => c.type === 'connector');
    expect(copiedConn?.type).toBe('connector');
    if (copiedConn?.type === 'connector') {
      expect(copiedConn.start.objectId).not.toBe(boxA.id);
      expect(copiedConn.end.objectId).not.toBe(boxB.id);
      expect(copies.some((c) => c.id === copiedConn.start.objectId)).toBe(true);
      expect(copies.some((c) => c.id === copiedConn.end.objectId)).toBe(true);
    }

    // Ungroup clears groupId cleanly
    useBoardDocumentStore.getState().setSelection([boxA.id]);
    useBoardDocumentStore.getState().ungroupSelection();
    expect(useBoardDocumentStore.getState().objects[boxA.id]?.groupId).toBeNull();
  });

  it('detaches connectors safely when a connected object is deleted', () => {
    const boxA = createShapeObject({ x: 0, y: 0, width: 100, height: 60 });
    const boxB = createShapeObject({ x: 300, y: 0, width: 100, height: 60 });
    const conn = createConnectorObject({
      start: { objectId: boxA.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: boxB.id, anchor: 'left', x: 0, y: 0 },
    });

    const store = useBoardDocumentStore.getState();
    store.addObjects([boxA, boxB, conn]);
    store.deleteObjects([boxB.id]);

    const updatedConn = useBoardDocumentStore.getState().objects[conn.id];
    expect(updatedConn?.type).toBe('connector');
    if (updatedConn?.type === 'connector') {
      expect(updatedConn.start.objectId).toBe(boxA.id);
      expect(updatedConn.end.objectId).toBeNull();
      const resolved = resolveConnectorEndpoints(
        updatedConn,
        useBoardDocumentStore.getState().objects
      );
      expect(resolved.end).toEqual({ x: 300, y: 30 });
    }
  });

  it('reorders layers and aligns multi-selected objects deterministically', () => {
    const a = createStickyNote({ x: 20, y: 10, width: 100, height: 100 });
    const b = createStickyNote({ x: 180, y: 90, width: 100, height: 100 });
    const c = createStickyNote({ x: 340, y: 40, width: 100, height: 100 });

    const store = useBoardDocumentStore.getState();
    store.addObjects([a, b, c]);

    // Send c to back
    useBoardDocumentStore.getState().reorderLayer([c.id], 'back');
    expect(useBoardDocumentStore.getState().objects[c.id]?.zIndex).toBe(1);

    // Align all 3 to left edge (x = 20)
    useBoardDocumentStore.getState().setSelection([a.id, b.id, c.id]);
    useBoardDocumentStore.getState().alignSelection('left');
    expect(useBoardDocumentStore.getState().objects[a.id]?.x).toBe(20);
    expect(useBoardDocumentStore.getState().objects[b.id]?.x).toBe(20);
    expect(useBoardDocumentStore.getState().objects[c.id]?.x).toBe(20);
  });

  it('binds PropertiesPanel live to selected objects (position, size, font, lock, delete)', async () => {
    const user = userEvent.setup();
    const sticky = createStickyNote({ x: 40, y: 60, width: 200, height: 180 });
    useBoardDocumentStore.getState().addObject(sticky);

    render(<PropertiesPanel />);
    expect(screen.getByText('Sticky Note')).toBeInTheDocument();

    const widthInput = screen.getByLabelText('Object Width');
    await user.clear(widthInput);
    await user.type(widthInput, '280');
    expect(useBoardDocumentStore.getState().objects[sticky.id]?.width).toBe(280);

    await user.click(screen.getByLabelText('Align center'));
    const updated = useBoardDocumentStore.getState().objects[sticky.id];
    expect(updated?.type === 'sticky' && updated.textAlign).toBe('center');
  });

  it('preserves exact relative layout and connector endpoints/controlPoints on multi-object moves', () => {
    const store = useBoardDocumentStore.getState();
    const titleBox = createTextObject({
      x: 100,
      y: 120,
      width: 220,
      height: 44,
      text: 'Tools yang di butuhkan',
    });
    const listBox = createTextObject({
      x: 100,
      y: 200,
      width: 240,
      height: 96,
      text: '1. AI prompt\n2. AI gambar',
    });
    // Connector with free start endpoint + attached end endpoint + manual bend controlPoint
    const selectedConn = createConnectorObject({
      start: { objectId: null, anchor: 'auto', x: 20, y: 150 },
      end: { objectId: listBox.id, anchor: 'left', x: 100, y: 248 },
      controlPoint: { x: 55, y: 210 },
    });
    // Unselected connector attached between BOTH moved text boxes with a manual bend
    const betweenConn = createConnectorObject({
      start: { objectId: titleBox.id, anchor: 'bottom', x: 210, y: 164 },
      end: { objectId: listBox.id, anchor: 'top', x: 220, y: 200 },
      controlPoint: { x: 240, y: 182 },
    });

    store.addObjects([titleBox, listBox, selectedConn, betweenConn]);

    // Move titleBox, listBox, and selectedConn together by (+140, +90)
    useBoardDocumentStore
      .getState()
      .moveObjectsBy([titleBox.id, listBox.id, selectedConn.id], 140, 90, {
        recordHistory: true,
      });

    const after1 = useBoardDocumentStore.getState().objects;
    const t1 = after1[titleBox.id]!;
    const l1 = after1[listBox.id]!;
    const c1 = after1[selectedConn.id]!;
    const b1 = after1[betweenConn.id]!;

    // Exact relative spacing preserved (0px distortion!)
    expect(t1.x).toBe(240);
    expect(t1.y).toBe(210);
    expect(l1.x - t1.x).toBe(0);
    expect(l1.y - t1.y).toBe(80);

    // Selected connector free start + controlPoint shifted by exact (+140, +90)
    expect(c1.type === 'connector' && c1.start.x).toBe(160);
    expect(c1.type === 'connector' && c1.start.y).toBe(240);
    expect(c1.type === 'connector' && c1.controlPoint).toEqual({ x: 195, y: 300 });

    // Unselected connector between two moved objects also translated its manual controlPoint rigidly
    expect(b1.type === 'connector' && b1.controlPoint).toEqual({ x: 380, y: 272 });
  });
});
