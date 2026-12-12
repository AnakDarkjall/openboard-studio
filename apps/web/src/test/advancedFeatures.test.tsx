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

import { BoardWorkspace } from '../components/workspace/BoardWorkspace';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import { useWorkshopStore } from '../store/workshopStore';
import {
  createFrameObject,
  createStickyNote,
} from '../utils/templateObjects';

describe('Phase 5 — Frames, Search, Timer & Presentation Mode', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
    useWorkshopStore.getState().resetForBoard(firstBoard.id);
  });

  it('moves contained objects in lockstep when dragging or nudging a Frame', () => {
    const board = useDashboardStore.getState().boards[0]!;
    useBoardDocumentStore.getState().loadBoardDocument(board.id, 'blank');

    const frame = createFrameObject({
      id: 'frm-move-test',
      title: 'Sprint Slide',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    });
    const insideNote = createStickyNote({
      id: 'sticky-in',
      x: 60,
      y: 60,
      width: 160,
      height: 120,
      text: 'Inside frame',
    });
    const outsideNote = createStickyNote({
      id: 'sticky-out',
      x: 600,
      y: 60,
      width: 160,
      height: 120,
      text: 'Outside frame',
    });

    useBoardDocumentStore.getState().addObjects([frame, insideNote, outsideNote]);
    useBoardDocumentStore.getState().moveObjectsBy([frame.id], 120, 80);

    const objs = useBoardDocumentStore.getState().objects;
    expect(objs[frame.id]?.x).toBe(120);
    expect(objs[frame.id]?.y).toBe(80);
    expect(objs[insideNote.id]?.x).toBe(180);
    expect(objs[insideNote.id]?.y).toBe(140);
    // Outside sticky stays untouched
    expect(objs[outsideNote.id]?.x).toBe(600);
    expect(objs[outsideNote.id]?.y).toBe(60);
  });

  it('finds matching board objects with In-Board Search and supports Presentation Mode navigation', async () => {
    const user = userEvent.setup();
    const retroBoard = useDashboardStore.getState().createBoard({
      title: 'Retro Deck QA',
      templateId: 'retrospective-deck',
    });

    render(<BoardWorkspace board={retroBoard} />);

    // Open In-Board Search via TopNavigation button
    await user.click(screen.getByRole('button', { name: 'Search in board' }));
    const searchInput = screen.getByLabelText('Search objects on board');
    await user.type(searchInput, 'Went Well');

    expect(screen.getByTestId('board-search-count')).toHaveTextContent('1/1');
    await user.click(screen.getByRole('button', { name: 'Close search' }));

    // Enter Presentation Mode and step across all 3 seeded retrospective frames
    await user.click(screen.getByRole('button', { name: 'Present board' }));
    expect(screen.getByTestId('presentation-slide-counter')).toHaveTextContent('1 / 3');

    await user.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(screen.getByTestId('presentation-slide-counter')).toHaveTextContent('2 / 3');

    await user.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(screen.getByTestId('presentation-slide-counter')).toHaveTextContent('3 / 3');

    await user.click(screen.getByRole('button', { name: 'Exit presentation mode' }));
    expect(screen.queryByTestId('presentation-slide-counter')).not.toBeInTheDocument();
  });

  it('transitions Workshop Timer cleanly across set duration, start, pause, and reset', () => {
    act(() => {
      useWorkshopStore.getState().setTimerDuration(3);
    });
    expect(useWorkshopStore.getState().timer.durationMs).toBe(180_000);
    expect(useWorkshopStore.getState().timer.status).toBe('idle');

    act(() => {
      useWorkshopStore.getState().startTimer();
    });
    expect(useWorkshopStore.getState().timer.status).toBe('running');
    expect(useWorkshopStore.getState().timer.endsAt).toBeTypeOf('number');

    act(() => {
      useWorkshopStore.getState().pauseTimer();
    });
    expect(useWorkshopStore.getState().timer.status).toBe('paused');
    expect(useWorkshopStore.getState().timer.endsAt).toBeNull();

    act(() => {
      useWorkshopStore.getState().resetTimer();
    });
    expect(useWorkshopStore.getState().timer.status).toBe('idle');
    expect(useWorkshopStore.getState().timer.remainingMs).toBe(180_000);
  });
});
