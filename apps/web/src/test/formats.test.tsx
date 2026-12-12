import type {
  KanbanObject,
  MatrixObject,
  TableObject,
  TimelineObject,
} from '@openboard/shared';
import { act, render, screen, within } from '@testing-library/react';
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
import {
  getSearchableTextForObject,
  useWorkshopStore,
} from '../store/workshopStore';
import {
  generateBoardSvg,
  parseImportedBoardJson,
  serializeBoardToJson,
} from '../utils/exportImport';

describe('Tahap F1 — Formats & Flows Menu, Interactive Formats & Cross-View Sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
    useWorkshopStore.getState().resetForBoard(firstBoard.id);
  });

  it('inserts Doc from Formats menu, toggles checklist items, and extracts stickies', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Formats Doc Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    await user.click(screen.getByTestId('formats-menu-trigger'));
    expect(screen.getByTestId('formats-menu-popover')).toBeInTheDocument();

    await user.click(screen.getByTestId('format-item-doc'));
    const docWidget = screen.getByTestId('format-widget-doc');
    expect(docWidget).toBeInTheDocument();
    expect(docWidget).toHaveTextContent('1/3 tasks done');

    // Toggle an unchecked checkbox inside the collaborative Doc
    const checkboxes = within(docWidget).getAllByRole('checkbox');
    await user.click(checkboxes[1]!);
    expect(docWidget).toHaveTextContent('2/3 tasks done');

    // Extract bullet lines into canvas Sticky Notes
    await user.click(within(docWidget).getByRole('button', { name: /Extract/i }));
    const stickies = Object.values(
      useBoardDocumentStore.getState().objects
    ).filter((o) => o.type === 'sticky');
    expect(stickies.length).toBeGreaterThanOrEqual(3);
  });

  it('syncs Table ↔ Kanban ↔ Timeline live via shared datasetId and reverts atomically on Undo', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Formats Sync Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // Insert Table
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-table'));

    const tableWidget = screen.getByTestId('format-widget-table');
    expect(tableWidget).toBeInTheDocument();

    // Spawn linked Kanban & Timeline views from Table header
    await user.click(
      within(tableWidget).getByRole('button', { name: /\+ Kanban/i })
    );
    await user.click(
      within(tableWidget).getByRole('button', { name: /\+ Timeline/i })
    );

    const kanbanWidget = screen.getByTestId('format-widget-kanban');
    const timelineWidget = screen.getByTestId('format-widget-timeline');
    expect(kanbanWidget).toBeInTheDocument();
    expect(timelineWidget).toBeInTheDocument();

    // All three widgets display Synced (3) badge
    const syncedBadges = screen.getAllByTestId('synced-dataset-badge');
    expect(syncedBadges).toHaveLength(3);
    expect(syncedBadges[0]).toHaveTextContent('Synced (3)');

    // Change status of "Launch Checklist & QA Sign-off" from To Do -> Done inside Table
    const statusSelect = within(tableWidget).getByLabelText(
      'Status for Launch Checklist & QA Sign-off'
    );
    await user.selectOptions(statusSelect, 'done');

    // Verify Kanban and Timeline received the update immediately
    const objs = Object.values(useBoardDocumentStore.getState().objects);
    const tbl = objs.find((o): o is TableObject => o.type === 'table')!;
    const knb = objs.find((o): o is KanbanObject => o.type === 'kanban')!;
    const tml = objs.find((o): o is TimelineObject => o.type === 'timeline')!;

    expect(tbl.datasetId).toBe(knb.datasetId);
    expect(knb.datasetId).toBe(tml.datasetId);
    expect(
      knb.records.find((r) => r.title === 'Launch Checklist & QA Sign-off')
        ?.status
    ).toBe('done');
    expect(
      tml.records.find((r) => r.title === 'Launch Checklist & QA Sign-off')
        ?.status
    ).toBe('done');

    // Move card left in Kanban (Done -> In Review) and verify Table updates too
    await user.click(
      within(kanbanWidget).getByRole('button', {
        name: 'Move Launch Checklist & QA Sign-off left',
      })
    );
    const updatedTable = Object.values(
      useBoardDocumentStore.getState().objects
    ).find((o): o is TableObject => o.type === 'table')!;
    expect(
      updatedTable.records.find(
        (r) => r.title === 'Launch Checklist & QA Sign-off'
      )?.status
    ).toBe('review');

    // Atomic Undo restores all 3 views back to "done" in one step
    act(() => {
      useBoardDocumentStore.getState().undo();
    });
    const afterUndoTable = Object.values(
      useBoardDocumentStore.getState().objects
    ).find((o): o is TableObject => o.type === 'table')!;
    const afterUndoKanban = Object.values(
      useBoardDocumentStore.getState().objects
    ).find((o): o is KanbanObject => o.type === 'kanban')!;
    expect(
      afterUndoTable.records.find(
        (r) => r.title === 'Launch Checklist & QA Sign-off'
      )?.status
    ).toBe('done');
    expect(
      afterUndoKanban.records.find(
        (r) => r.title === 'Launch Checklist & QA Sign-off'
      )?.status
    ).toBe('done');
  });

  it('supports Matrix preset switching, cell notes, and Prototype click-through Preview', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Formats Matrix & Prototype Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // 1. Insert Matrix, switch preset to SWOT, and add a cell item
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-matrix'));

    const matrixWidget = screen.getByTestId('format-widget-matrix');
    await user.selectOptions(
      within(matrixWidget).getByLabelText('Matrix preset'),
      'swot'
    );
    const matrixObj = Object.values(
      useBoardDocumentStore.getState().objects
    ).find((o): o is MatrixObject => o.type === 'matrix')!;
    expect(matrixObj.preset).toBe('swot');

    const cellInput = within(matrixWidget).getByLabelText(
      'Add item to cell 1-1'
    );
    await user.type(cellInput, 'Fast local-first CRDT sync{enter}');
    expect(matrixWidget).toHaveTextContent('Fast local-first CRDT sync');

    // 2. Insert Prototype, switch to Preview mode, and click through linked hotspots
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-prototype'));

    const protoWidget = screen.getByTestId('format-widget-prototype');
    expect(
      within(protoWidget).getByTestId('prototype-active-screen')
    ).toHaveAttribute('data-screen-name', '1. Welcome');

    // Enter interactive Preview mode
    await user.click(within(protoWidget).getByTestId('prototype-mode-toggle'));

    // Click primary hotspot button -> navigates to 2. Dashboard
    await user.click(
      within(protoWidget).getByRole('button', {
        name: /Continue to Dashboard/i,
      })
    );
    expect(
      within(protoWidget).getByTestId('prototype-active-screen')
    ).toHaveAttribute('data-screen-name', '2. Dashboard');

    // Click card hotspot -> navigates to 3. Board Detail
    await user.click(
      within(protoWidget).getByRole('button', { name: /Q4 Product Launch/i })
    );
    expect(
      within(protoWidget).getByTestId('prototype-active-screen')
    ).toHaveAttribute('data-screen-name', '3. Board Detail');

    // Click Back history button -> returns to 2. Dashboard
    await user.click(
      within(protoWidget).getByRole('button', {
        name: 'Go to previous prototype screen',
      })
    );
    expect(
      within(protoWidget).getByTestId('prototype-active-screen')
    ).toHaveAttribute('data-screen-name', '2. Dashboard');

    // 3. Insert Diagram & Slides and verify Search, SVG export & JSON import round-trip
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-diagram'));
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-slides'));

    const allObjs = useBoardDocumentStore.getState().objects;
    expect(
      Object.values(allObjs).filter((o) => o.type === 'frame')
    ).toHaveLength(3);
    expect(
      Object.values(allObjs).some((o) =>
        getSearchableTextForObject(o).includes('Fast local-first CRDT sync')
      )
    ).toBe(true);

    const { svg } = generateBoardSvg(allObjs);
    expect(svg).toContain('SWOT Matrix');
    expect(svg).toContain('Interactive App Prototype');

    const json = serializeBoardToJson(board, allObjs);
    const reimported = parseImportedBoardJson(json);
    expect(Object.keys(reimported.objects)).toHaveLength(
      Object.keys(allObjs).length
    );
  });

  it('supports Tahap F2 Engage activities (Live Poll, Spinner Wheel, Quick Quiz) and Talktrack chapters', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Tahap F2 Engage & Talktrack Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // 1. Insert Engage activity -> cast Live Poll vote
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-engage'));
    const engageWidget = screen.getByTestId('format-widget-engage');
    expect(engageWidget).toBeInTheDocument();

    await user.click(
      within(engageWidget).getByRole('button', {
        name: /^Visual AI Flows on Canvas/i,
      })
    );
    expect(engageWidget).toHaveTextContent('100% (1)');
    expect(engageWidget).toHaveTextContent('1 total vote');

    // Switch to Spinner Wheel & spin
    await user.click(within(engageWidget).getByTestId('engage-tab-spinner'));
    await user.click(within(engageWidget).getByTestId('spinner-spin-btn'));
    expect(
      within(engageWidget).getByTestId('spinner-winner-banner')
    ).toHaveTextContent('Selected:');

    // Switch to Quick Quiz, pick answer & reveal
    await user.click(within(engageWidget).getByTestId('engage-tab-quiz'));
    await user.click(
      within(engageWidget).getByRole('button', {
        name: /Table, Kanban & Timeline/i,
      })
    );
    await user.click(within(engageWidget).getByTestId('quiz-reveal-btn'));
    expect(within(engageWidget).getByTestId('quiz-reveal-btn')).toHaveTextContent(
      'Hide Answer'
    );

    // 2. Insert Talktrack, bookmark camera views & jump cleanly
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-talktrack'));
    const talktrackWidget = screen.getByTestId('format-widget-talktrack');
    expect(talktrackWidget).toBeInTheDocument();

    const chInput = within(talktrackWidget).getByLabelText(
      'Chapter bookmark label'
    );
    await user.type(chInput, 'Architecture Overview');
    await user.click(
      within(talktrackWidget).getByTestId('talktrack-bookmark-btn')
    );
    expect(talktrackWidget).toHaveTextContent('Architecture Overview');
  });

  it('executes a chained 3-step Visual AI Flow (Doc -> Matrix -> Table) on the canvas', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Tahap F2 Visual AI Flows Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // Insert 3-Step Visual AI Flow chain from Formats menu
    await user.click(screen.getByTestId('formats-menu-trigger'));
    await user.click(screen.getByTestId('format-item-flows'));

    const flowNodes = screen.getAllByTestId('format-widget-flow_node');
    expect(flowNodes).toHaveLength(3);

    // Click "Run Flow (3)" on Step 1 -> sequentially executes Step 1, Step 2, Step 3!
    const runFlowBtn = within(flowNodes[0]!).getByTestId('flow-run-chain-btn');
    expect(runFlowBtn).toHaveTextContent('Run Flow (3)');
    await user.click(runFlowBtn);

    // Verify all 3 native editable Formats were created on canvas!
    const objs = Object.values(useBoardDocumentStore.getState().objects);
    expect(objs.some((o) => o.type === 'doc')).toBe(true);
    expect(objs.some((o) => o.type === 'matrix')).toBe(true);
    expect(objs.some((o) => o.type === 'table')).toBe(true);
    expect(
      objs.filter((o) => o.type === 'flow_node' && o.status === 'completed')
    ).toHaveLength(3);

    // Verify SVG export & JSON import round-trip preserve Tahap F2 objects
    const allMap = useBoardDocumentStore.getState().objects;
    const { svg } = generateBoardSvg(allMap);
    expect(svg).toContain('Step 1');
    const reimported = parseImportedBoardJson(
      serializeBoardToJson(board, allMap)
    );
    expect(Object.keys(reimported.objects)).toHaveLength(
      Object.keys(allMap).length
    );
  });
});
