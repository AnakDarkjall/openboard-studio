import { render, screen } from '@testing-library/react';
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
import { useAiSettingsStore } from '../store/aiSettingsStore';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import { useWorkshopStore } from '../store/workshopStore';

describe('Phase 7 — Optional AI Studio UI & Atomic Undo', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAiSettingsStore.getState().selectPreset('local');
    useAiSettingsStore.getState().setActiveTab('quick');
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
    useWorkshopStore.getState().resetForBoard(firstBoard.id);
  });

  it('generates Mind Map, Sticky Notes, Clusters stickies, and reverts cleanly with atomic Undo', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'AI Studio Unit Test Board',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);

    // Open Optional AI Studio from top bar
    await user.click(screen.getByRole('button', { name: 'AI Studio' }));
    expect(screen.getByText('Optional AI Studio')).toBeInTheDocument();

    // Expand optional provider settings & verify built-in local free engine is default
    await user.click(screen.getByRole('button', { name: 'AI provider settings' }));
    const providerSelect = screen.getByLabelText('AI provider mode') as HTMLSelectElement;
    expect(providerSelect.value).toBe('local');

    // Generate Mind Map
    const promptBox = screen.getByLabelText('AI prompt input');
    await user.type(promptBox, 'Product Launch Strategy');
    await user.click(screen.getByRole('button', { name: /Generate Mind Map/i }));

    expect(screen.getByTestId('ai-result-card')).toHaveTextContent(
      /Product Launch Strategy/i
    );
    const afterMindMapCount = Object.keys(
      useBoardDocumentStore.getState().objects
    ).length;
    expect(afterMindMapCount).toBeGreaterThanOrEqual(5);

    // Atomic Undo reverts the entire generated Mind Map in one click
    await user.click(
      screen.getByTestId('ai-result-card').querySelector('button')!
    );
    expect(Object.keys(useBoardDocumentStore.getState().objects)).toHaveLength(0);

    // Generate Sticky Notes and then Organize them into a themed Frame
    await user.click(screen.getByRole('radio', { name: 'Sticky Notes' }));
    await user.clear(screen.getByLabelText('AI prompt input'));
    await user.type(
      screen.getByLabelText('AI prompt input'),
      'Improve zoom ergonomics\nAdd keyboard shortcuts\nOptimize backend sync'
    );
    await user.click(screen.getByRole('button', { name: /Generate Sticky Notes/i }));
    expect(Object.keys(useBoardDocumentStore.getState().objects)).toHaveLength(3);

    await user.click(screen.getByRole('radio', { name: 'Organize Stickies' }));
    await user.click(
      screen.getByRole('button', { name: /Organize Sticky Notes/i })
    );

    const objsAfterCluster = Object.values(
      useBoardDocumentStore.getState().objects
    );
    expect(objsAfterCluster.some((o) => o.type === 'frame')).toBe(true);
    expect(objsAfterCluster.filter((o) => o.type === 'sticky')).toHaveLength(3);
  }, 15_000);

  it('supports Free AI Provider presets, Document/Text-to-Mind Map (4 styles), and Free Web AI Bridge', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Doc-to-MindMap Test Board',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);

    // Open AI Studio & inspect Free AI Provider presets
    await user.click(screen.getByRole('button', { name: 'AI Studio' }));
    await user.click(screen.getByRole('button', { name: 'AI provider settings' }));

    // Select Google Gemini Free preset and verify auto-populated model
    await user.click(screen.getByTestId('ai-preset-gemini'));
    expect((screen.getByLabelText('Model name') as HTMLInputElement).value).toBe(
      'gemini-2.5-flash'
    );

    // Select OpenRouter Free preset
    await user.click(screen.getByTestId('ai-preset-openrouter'));
    expect((screen.getByLabelText('Model name') as HTMLInputElement).value).toBe(
      'openrouter/free'
    );

    // Switch back to Built-in Local Free Engine
    await user.click(screen.getByTestId('ai-preset-local'));

    // Switch to PDF / Doc Map tab
    await user.click(screen.getByTestId('ai-tab-document'));
    expect(screen.getByTestId('doc-to-mindmap-panel')).toBeInTheDocument();

    // Load sample structured document and generate Horizontal Tree Mind Map
    await user.click(
      screen.getByRole('button', { name: /Pakai contoh dokumen/i })
    );
    await user.click(screen.getByTestId('doc-style-tree-mindmap'));
    await user.click(screen.getByTestId('doc-visualize-btn'));

    expect(screen.getByTestId('doc-visual-result-card')).toHaveTextContent(
      /tree-mindmap/i
    );
    const afterTree = Object.values(useBoardDocumentStore.getState().objects);
    expect(afterTree.some((o) => o.type === 'shape')).toBe(true);
    expect(afterTree.some((o) => o.type === 'connector')).toBe(true);

    // Generate Visual Summary (creates Summary Frame + Companion Doc)
    await user.click(screen.getByTestId('doc-style-visual-summary'));
    await user.click(screen.getByTestId('doc-visualize-btn'));
    const afterSummary = Object.values(useBoardDocumentStore.getState().objects);
    expect(afterSummary.some((o) => o.type === 'frame')).toBe(true);
    expect(afterSummary.some((o) => o.type === 'doc')).toBe(true);

    // Use Free Web AI Bridge (paste JSON reply from ChatGPT/Claude/Gemini/DeepSeek Web)
    await user.click(
      screen.getByRole('button', {
        name: /Pakai ChatGPT \/ Claude \/ Gemini \/ DeepSeek Web Gratis/i,
      })
    );
    const webReplyBox = screen.getByLabelText(
      'Paste Web AI JSON or Markdown reply'
    );
    await user.click(webReplyBox);
    await user.paste(
      JSON.stringify({
        title: 'Web AI Study Map',
        overview: 'Generated from free web chat.',
        keyTakeaways: ['Zero API keys needed'],
        actionItems: ['Review nodes'],
        branches: [
          { label: 'Core Concept', children: ['Node Alpha', 'Node Beta'] },
        ],
      })
    );
    await user.click(screen.getByTestId('doc-style-study-cards'));
    await user.click(screen.getByTestId('apply-web-ai-reply-btn'));
    expect(screen.getByTestId('doc-visual-result-card')).toHaveTextContent(
      'Web AI Study Map'
    );
  }, 15_000);
});
