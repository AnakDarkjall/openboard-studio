import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Lightweight react-konva stub for jsdom (real Konva canvas is verified in Chromium)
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

import { BoardWorkspace } from '../components/workspace/BoardWorkspace';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import { createStickyNote } from '../utils/templateObjects';

describe('BoardWorkspace & Infinite Canvas Controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
  });

  it('renders workspace layout with top nav, 10-tool toolbar, zoom HUD, minimap, and properties', () => {
    const board = useDashboardStore.getState().boards[0]!;
    render(<BoardWorkspace board={board} />);

    expect(screen.getByRole('button', { name: board.title })).toBeInTheDocument();
    expect(screen.getByLabelText('Canvas tools')).toBeInTheDocument();
    expect(screen.getByLabelText('Select (V)')).toBeInTheDocument();
    expect(screen.getByLabelText('Hand / Pan (H)')).toBeInTheDocument();
    expect(screen.getByLabelText('Sticky Note (N)')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-minimap')).toBeInTheDocument();
    expect(screen.getByLabelText('Contextual properties panel')).toBeInTheDocument();
  });

  it('supports zoom controls, document undo/redo buttons, tool options bar, and shortcuts', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().boards[0]!;
    render(<BoardWorkspace board={board} />);

    const initialScale = useCanvasStore.getState().viewport.scale;
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(useCanvasStore.getState().viewport.scale).toBeGreaterThan(initialScale);

    // Add a sticky note and verify Undo/Redo via TopNavigation buttons
    const initialCount = Object.keys(useBoardDocumentStore.getState().objects).length;
    act(() => {
      useBoardDocumentStore
        .getState()
        .addObject(createStickyNote({ x: 100, y: 100, text: 'Sprint goal' }));
    });
    expect(Object.keys(useBoardDocumentStore.getState().objects).length).toBe(
      initialCount + 1
    );

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(Object.keys(useBoardDocumentStore.getState().objects).length).toBe(
      initialCount
    );

    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(Object.keys(useBoardDocumentStore.getState().objects).length).toBe(
      initialCount + 1
    );

    // Switch to Shape tool via keyboard shortcut "s" and verify ToolOptionsBar renders
    await user.keyboard('s');
    expect(useCanvasStore.getState().activeTool).toBe('shape');
    expect(screen.getByLabelText('Active tool options')).toBeInTheDocument();

    // Toggle minimap via "m"
    await user.keyboard('m');
    expect(screen.queryByTestId('canvas-minimap')).not.toBeInTheDocument();
  });

  it('renames the active board inline from TopNavigation and persists to dashboard store', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().boards[0]!;
    render(<BoardWorkspace board={board} />);

    await user.click(screen.getByTitle('Click to rename board'));
    const input = screen.getByLabelText('Board title');
    await user.clear(input);
    await user.type(input, 'Renamed Studio Board{Enter}');

    const updated = useDashboardStore
      .getState()
      .boards.find((b) => b.id === board.id);
    expect(updated?.title).toBe('Renamed Studio Board');
  });
});
