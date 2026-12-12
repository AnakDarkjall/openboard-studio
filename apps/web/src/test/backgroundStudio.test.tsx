import { render, screen, waitFor } from '@testing-library/react';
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
import { useCanvasStore } from '../store/canvasStore';
import { useDashboardStore } from '../store/dashboardStore';
import {
  BG_MAX_FILE_BYTES,
  computeSmartBackgroundRecommendation,
  validateBackgroundFile,
} from '../utils/backgroundProcessor';

describe('Custom Canvas Background Studio & Smart Auto-Safe Rules', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore.getState().updateSettings({
      gridStyle: 'dots',
      customBackground: undefined,
    });
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
  });

  it('validates allowed image formats and enforces max 10MB file size rule', () => {
    expect(
      validateBackgroundFile({ name: 'photo.jpg', type: 'image/jpeg', size: 1024 })
    ).toEqual({ ok: true });
    expect(
      validateBackgroundFile({ name: 'banner.webp', type: 'image/webp', size: 2048 })
    ).toEqual({ ok: true });

    const badFormat = validateBackgroundFile({
      name: 'notes.pdf',
      type: 'application/pdf',
      size: 1024,
    });
    expect(badFormat.ok).toBe(false);

    const tooLarge = validateBackgroundFile({
      name: 'raw.png',
      type: 'image/png',
      size: BG_MAX_FILE_BYTES + 1,
    });
    expect(tooLarge.ok).toBe(false);
  });

  it('auto-recommends Ambient Contain for portrait photos and boosts veil/blur for busy or low-res photos', () => {
    const portraitRec = computeSmartBackgroundRecommendation({
      width: 600,
      height: 1000,
      avgLuminance: 140,
      busynessScore: 30,
    });
    expect(portraitRec.orientation).toBe('portrait');
    expect(portraitRec.recommendedFitMode).toBe('ambient-contain');
    expect(portraitRec.warnings.length).toBeGreaterThanOrEqual(1);

    const busyLowRes = computeSmartBackgroundRecommendation({
      width: 500,
      height: 350,
      avgLuminance: 120,
      busynessScore: 68,
    });
    expect(busyLowRes.orientation).toBe('landscape');
    expect(busyLowRes.recommendedBlurPx).toBeGreaterThanOrEqual(5);
    expect(busyLowRes.recommendedVeilOpacity).toBeGreaterThanOrEqual(0.6);
    expect(busyLowRes.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('opens Custom Background Studio, applies presets, solid colors, extra grid styles, and resets cleanly', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().boards[0]!;
    render(<BoardWorkspace board={board} />);

    // Open Background Studio from bottom ZoomControls bar
    await user.click(screen.getByTestId('open-background-studio-btn'));
    expect(screen.getByTestId('background-studio-modal')).toBeInTheDocument();

    // Switch to Presets tab and select Pinboard Cork texture
    await user.click(screen.getByTestId('bg-tab-presets'));
    await user.click(screen.getByTestId('bg-preset-corkboard'));
    expect(useCanvasStore.getState().settings.customBackground?.kind).toBe('preset');
    expect(useCanvasStore.getState().settings.customBackground?.presetId).toBe(
      'corkboard'
    );
    expect(screen.getByTestId('canvas-background-layer')).toHaveAttribute(
      'data-bg-preset',
      'corkboard'
    );

    // Combine custom background with Isometric grid overlay
    await user.click(screen.getByTestId('bg-grid-isometric'));
    expect(useCanvasStore.getState().settings.gridStyle).toBe('isometric');

    // Switch to Solid Color tab and pick Slate Dark
    await user.click(screen.getByTestId('bg-tab-solid'));
    await user.click(screen.getByTestId('bg-solid-#0f172a'));
    expect(useCanvasStore.getState().settings.customBackground?.kind).toBe('solid');
    expect(useCanvasStore.getState().settings.customBackground?.color).toBe('#0f172a');

    // Reset back to default surface
    await user.click(screen.getByTestId('bg-reset-btn'));
    await waitFor(() => {
      expect(useCanvasStore.getState().settings.customBackground?.kind).toBe(
        'surface'
      );
      expect(useCanvasStore.getState().settings.gridStyle).toBe('dots');
    });
  });
});
