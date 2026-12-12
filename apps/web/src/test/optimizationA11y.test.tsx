import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-konva', () => {
  const PassThrough = React.forwardRef<unknown, { children?: React.ReactNode }>(
    ({ children }, _ref) => <div>{children}</div>
  );
  PassThrough.displayName = 'KonvaGroup';

  const Stage = React.forwardRef<
    unknown,
    { children?: React.ReactNode; width: number; height: number }
  >(({ children, width, height }, _ref) => (
    <div data-testid="konva-stage-stub" data-width={width} data-height={height}>
      {children}
    </div>
  ));
  Stage.displayName = 'Stage';

  const Transformer = React.forwardRef<unknown, Record<string, unknown>>(
    (_props, ref) => {
      React.useImperativeHandle(ref, () => ({
        nodes: () => [],
        getLayer: () => ({ batchDraw: () => {} }),
      }));
      return null;
    }
  );
  Transformer.displayName = 'Transformer';

  return {
    Stage,
    Layer: PassThrough,
    Group: PassThrough,
    Transformer,
    Shape: () => null,
    Rect: () => null,
    Circle: () => null,
    Ellipse: () => null,
    RegularPolygon: () => null,
    Arrow: () => null,
    Image: () => null,
    Line: () => null,
    Text: ({ text }: { text?: string }) => <span>{text}</span>,
  };
});

import type { BoardObject } from '@openboard/shared';
import { BoardWorkspace } from '../components/workspace/BoardWorkspace';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import { createStickyNote } from '../utils/templateObjects';

describe('Phase 6 — Viewport Culling, Memory Bounds & WCAG 2.1 AA Accessibility', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
  });

  it('culls off-screen objects on a 2,200-object board and bounds undo stack depth', () => {
    const board = useDashboardStore.getState().createBoard({
      title: '2200 Object Stress Board',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);

    // Populate 2,200 spread-out sticky notes across a 12,000 x 8,000 world grid
    const massive: Record<string, BoardObject> = {};
    for (let i = 0; i < 2200; i += 1) {
      const col = i % 55;
      const row = Math.floor(i / 55);
      const id = `stress-sticky-${i}`;
      massive[id] = createStickyNote({
        id,
        x: col * 240 - 400,
        y: row * 200 - 300,
        width: 180,
        height: 140,
        text: `Note ${i}`,
        zIndex: i + 1,
      });
    }

    act(() => {
      useBoardDocumentStore.getState().importObjects(massive, 'replace');
      useCanvasStore.getState().resetZoom();
    });

    const container = screen.getByTestId('infinite-canvas-container');
    const total = Number(container.getAttribute('data-total-objects'));
    const rendered = Number(container.getAttribute('data-rendered-objects'));

    expect(total).toBe(2200);
    // Spatial viewport culling should mount only a small fraction of the 2,200 objects
    expect(rendered).toBeGreaterThan(5);
    expect(rendered).toBeLessThan(150);

    // Push 16 edits and confirm adaptive undo cap keeps history <= 12 snapshots on >1,500-object boards
    act(() => {
      for (let step = 0; step < 16; step += 1) {
        useBoardDocumentStore
          .getState()
          .updateObject('stress-sticky-0', { x: step * 10 });
      }
    });
    expect(useBoardDocumentStore.getState().past.length).toBeLessThanOrEqual(12);
  });

  it('provides WCAG skip link, screen-reader live announcer, and Keyboard Shortcuts modal', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().boards[0]!;
    render(<BoardWorkspace board={board} />);

    // Skip-to-canvas landmark link and polite live announcer exist
    expect(
      screen.getByRole('link', { name: 'Skip to whiteboard canvas' })
    ).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Infinite whiteboard workspace' })).toBeInTheDocument();

    const announcer = screen.getByTestId('sr-announcer');
    expect(announcer).toHaveTextContent(/Active tool: select/i);

    // Open Keyboard Shortcuts dialog via Zoom HUD button
    await user.click(screen.getByRole('button', { name: 'Keyboard shortcuts help' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Keyboard Shortcuts & Accessibility',
    });
    expect(dialog).toBeInTheDocument();

    // Close dialog cleanly with Escape key
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: 'Keyboard Shortcuts & Accessibility' })
    ).not.toBeInTheDocument();
  });
});
