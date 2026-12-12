import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { clearBoardPreviewCache } from '../components/dashboard/BoardLivePreview';
import { useDashboardStore } from '../store/dashboardStore';
import { useThemeStore } from '../store/themeStore';
import { createShapeObject, createTextObject } from '../utils/templateObjects';

describe('DashboardLayout & Board Management', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearBoardPreviewCache();
    useDashboardStore.getState().resetDemoData();
    useThemeStore.getState().setTheme('light');
  });

  it('renders starter boards, template gallery, and supports live search filtering', async () => {
    const user = userEvent.setup();
    render(<DashboardLayout />);

    expect(screen.getByText('OpenBoard Studio — System Blueprint')).toBeInTheDocument();
    expect(screen.getByText('Start from a template')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Search boards');
    await user.type(searchInput, 'Kanban');

    expect(screen.getByText('Phase 1–4 Delivery Kanban')).toBeInTheDocument();
    expect(
      screen.queryByText('OpenBoard Studio — System Blueprint')
    ).not.toBeInTheDocument();
  });

  it('creates a new board from the modal and opens it immediately', async () => {
    const user = userEvent.setup();
    render(<DashboardLayout />);

    await user.click(screen.getByRole('button', { name: /new board/i }));
    const dialog = screen.getByRole('dialog');

    const titleInput = within(dialog).getByLabelText(/board title/i);
    await user.type(titleInput, 'Q1 Architecture Sync');
    await user.click(within(dialog).getByRole('button', { name: /create & open board/i }));

    const state = useDashboardStore.getState();
    const created = state.boards.find((b) => b.title === 'Q1 Architecture Sync');
    expect(created).toBeDefined();
    expect(state.activeBoardId).toBe(created?.id);
  });

  it('duplicates and deletes a board via its action menu', async () => {
    const user = userEvent.setup();
    render(<DashboardLayout />);

    const initialCount = useDashboardStore.getState().boards.length;

    await user.click(
      screen.getByRole('button', {
        name: /board actions for Phase 1–4 Delivery Kanban/i,
      })
    );
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));

    expect(useDashboardStore.getState().boards.length).toBe(initialCount + 1);
    expect(screen.getByText('Phase 1–4 Delivery Kanban (Copy)')).toBeInTheDocument();

    // Delete the duplicated copy
    await user.click(
      screen.getByRole('button', {
        name: /board actions for Phase 1–4 Delivery Kanban \(Copy\)/i,
      })
    );
    await user.click(screen.getByRole('button', { name: 'Delete board' }));

    const confirmDialog = screen.getByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete board' }));

    expect(useDashboardStore.getState().boards.length).toBe(initialCount);
  });

  it('toggles light and dark theme and updates document root class', async () => {
    const user = userEvent.setup();
    render(<DashboardLayout />);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    await user.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(useThemeStore.getState().theme).toBe('dark');
  });

  it('renders live project preview of actual canvas objects inside All Boards cards', () => {
    const board = useDashboardStore.getState().createBoard({
      title: 'Ide Buat Konten Live Preview',
      templateId: 'blank',
      openImmediately: false,
    });
    const txt = createTextObject({ x: 40, y: 40, text: 'Tools AI Konten' });
    const shape = createShapeObject({
      shapeKind: 'arrow',
      x: 120,
      y: 120,
      width: 140,
      height: 6,
      rotation: 35,
    });
    window.localStorage.setItem(
      `openboard-studio:doc:v1:${board.id}`,
      JSON.stringify({
        boardId: board.id,
        schemaVersion: 1,
        objects: { [txt.id]: txt, [shape.id]: shape },
        updatedAt: new Date().toISOString(),
      })
    );

    render(<DashboardLayout />);
    const preview = screen.getByTestId(`board-live-preview-${board.id}`);
    expect(preview).toHaveAttribute('data-preview-mode', 'live');
    expect(preview).toHaveTextContent('2 objek');
  });
});
