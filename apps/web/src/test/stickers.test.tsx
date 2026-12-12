import type { ImageObject } from '@openboard/shared';
import { act, render, screen, waitFor } from '@testing-library/react';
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
import { clearGiphyCache } from '../components/workspace/StickersPopover';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCanvasStore } from '../store/canvasStore';
import { useCustomStickerStore } from '../store/customStickerStore';
import { useDashboardStore } from '../store/dashboardStore';
import { useWorkshopStore } from '../store/workshopStore';

// Valid 1x1 transparent PNG bytes
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makePngFile(name: string): File {
  const bin = atob(TINY_PNG_BASE64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], name, { type: 'image/png' });
}

describe('Stickers, Emojis, Live Animated GIFs & Custom Sticker Maker', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearGiphyCache();
    useCustomStickerStore.setState({
      stickers: [],
      giphyApiKey: '',
      giphyRating: 'pg-13',
      giphyMediaType: 'gifs',
    });
    useDashboardStore.getState().resetDemoData();
    const firstBoard = useDashboardStore.getState().boards[0]!;
    useCanvasStore
      .getState()
      .initializeBoardCanvas(firstBoard.id, { width: 1280, height: 760 });
    useWorkshopStore.getState().resetForBoard(firstBoard.id);
  });

  it('stamps built-in die-cut stickers, emojis, and live animated GIFs onto the canvas', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Stickers & GIFs Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // Open Stickers, Emojis & GIFs popover
    await user.click(screen.getByTestId('stickers-menu-trigger'));
    expect(screen.getByTestId('stickers-popover')).toBeInTheDocument();

    // 1. Stamp a die-cut sticker
    await user.click(screen.getByTestId('builtin-sticker-stk-ship-it'));

    // 2. Switch to Emojis tab & stamp Rocket emoji
    await user.click(screen.getByTestId('stickers-tab-emojis'));
    await user.click(screen.getByTestId('emoji-item-rocket'));

    // 3. Switch to GIFs tab & stamp an Animated GIF
    await user.click(screen.getByTestId('stickers-tab-gifs'));
    await user.click(screen.getByTestId('builtin-gif-gif-rocket-launch'));

    const objs = Object.values(useBoardDocumentStore.getState().objects);
    const images = objs.filter((o): o is ImageObject => o.type === 'image');
    expect(images).toHaveLength(3);
    expect(images.some((i) => i.stickerKind === 'sticker')).toBe(true);
    expect(images.some((i) => i.stickerKind === 'emoji')).toBe(true);
    expect(images.some((i) => i.stickerKind === 'gif' && i.isAnimated)).toBe(
      true
    );

    // AnimatedMediaOverlay renders the live animated GIF <img> on canvas
    expect(screen.getByTestId('animated-canvas-gif')).toBeInTheDocument();
  });

  it('creates a custom sticker from an uploaded image, saves it to My Stickers, and stamps it on canvas', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Custom Sticker Maker Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    await user.click(screen.getByTestId('stickers-menu-trigger'));
    await user.click(screen.getByTestId('open-custom-sticker-maker-btn'));
    expect(screen.getByTestId('custom-sticker-modal')).toBeInTheDocument();

    // Upload a PNG file into the Custom Sticker Maker
    const input = screen.getByTestId(
      'custom-sticker-file-input'
    ) as HTMLInputElement;
    // In jsdom, Image onload doesn't fire automatically for data URLs, so use a GIF or trigger load gracefully
    const file = makePngFile('my-cat-mascot.png');
    await user.upload(input, file);

    // Trigger mock image onload fallback if preview hasn't resolved yet (jsdom image decoding stub)
    await waitFor(
      () => {
        expect(
          (screen.getByLabelText('Custom sticker name') as HTMLInputElement)
            .value
        ).toBe('my cat mascot');
      },
      { timeout: 2000 }
    );

    // Also test animated GIF custom sticker path (sets preview synchronously via FileReader without Image decode!)
    const gifFile = new File(
      [new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])],
      'dancing-mascot.gif',
      { type: 'image/gif' }
    );
    await user.upload(input, gifFile);

    await waitFor(() => {
      expect(
        screen.getByTestId('custom-sticker-preview-img')
      ).toBeInTheDocument();
    });

    const nameInput = screen.getByLabelText('Custom sticker name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Mascot Dance');

    await user.click(screen.getByTestId('save-and-stamp-sticker-btn'));

    // Saved to personal My Stickers library
    expect(useCustomStickerStore.getState().stickers).toHaveLength(1);
    expect(useCustomStickerStore.getState().stickers[0]!.name).toBe(
      'Mascot Dance'
    );

    // Stamped directly onto the canvas as a custom-sticker ImageObject
    const objs = Object.values(useBoardDocumentStore.getState().objects);
    const customImg = objs.find(
      (o): o is ImageObject =>
        o.type === 'image' &&
        o.stickerKind === 'custom-sticker' &&
        o.alt === 'Mascot Dance'
    );
    expect(customImg).toBeDefined();
    expect(customImg?.lockAspectRatio).toBe(true);
  });

  it('locks aspect ratio by default on stickers/images and scales Width & Height proportionally until unlocked', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Aspect Ratio Lock Test',
      templateId: 'blank',
    });

    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // Stamp a 192x96 (2:1) die-cut sticker -> automatically selected & aspect-locked
    await user.click(screen.getByTestId('stickers-menu-trigger'));
    await user.click(screen.getByTestId('builtin-sticker-stk-ship-it'));

    const lockBtn = screen.getByTestId('aspect-ratio-lock-btn');
    expect(lockBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lockBtn).toHaveTextContent('Ratio Locked');

    // Change Width 192 -> 300 while locked: Height automatically scales 96 -> 150 (2:1 preserved!)
    const widthInput = screen.getByLabelText('Object Width') as HTMLInputElement;
    const heightInput = screen.getByLabelText('Object Height') as HTMLInputElement;
    await user.clear(widthInput);
    await user.type(widthInput, '300{enter}');
    expect(heightInput.value).toBe('150');

    // Unlock aspect ratio -> Width can now change independently without altering Height
    await user.click(lockBtn);
    expect(lockBtn).toHaveAttribute('aria-pressed', 'false');
    expect(lockBtn).toHaveTextContent('Free Size');

    await user.clear(widthInput);
    await user.type(widthInput, '400{enter}');
    expect(heightInput.value).toBe('150');
  });

  it('supports GIPHY Pro pagination (+24 Load More), GIPHY Stickers mode, categories, rating picker, and query caching', async () => {
    const user = userEvent.setup();
    const fetchedUrls: string[] = [];

    const makeMockPage = (prefix: string, count: number, total: number) => ({
      data: Array.from({ length: count }, (_, idx) => ({
        id: `${prefix}-${idx + 1}`,
        title: `${prefix} GIF ${idx + 1}`,
        images: {
          fixed_width_small: {
            url: `https://media.giphy.com/${prefix}-${idx + 1}-sm.gif`,
            width: '100',
            height: '100',
          },
          fixed_width: {
            url: `https://media.giphy.com/${prefix}-${idx + 1}.gif`,
            width: '200',
            height: '180',
          },
        },
      })),
      pagination: { total_count: total, count, offset: 0 },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (url.includes('/v1/stickers/search')) {
        return new Response(JSON.stringify(makeMockPage('stk-meme', 6, 6)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/v1/stickers/trending')) {
        return new Response(JSON.stringify(makeMockPage('stk', 10, 10)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('offset=24')) {
        return new Response(JSON.stringify(makeMockPage('p2', 24, 120)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(makeMockPage('p1', 24, 120)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      useCustomStickerStore.getState().setGiphyApiKey('demo-test-giphy-key');
      expect(window.localStorage.getItem('openboard-studio:giphy-key:v1')).toBe(
        'demo-test-giphy-key'
      );

      const board = useDashboardStore.getState().createBoard({
        title: 'GIPHY Pro Test',
        templateId: 'blank',
      });
      render(<BoardWorkspace board={board} />);

      await user.click(screen.getByTestId('stickers-menu-trigger'));
      await user.click(screen.getByTestId('stickers-tab-gifs'));

      // Initial load: limit=24, offset=0, rating=pg-13
      await waitFor(() => {
        expect(screen.getByTestId('giphy-load-more-btn')).toBeInTheDocument();
      });
      expect(
        fetchedUrls.some(
          (u) =>
            u.includes('/v1/gifs/trending') &&
            u.includes('limit=24') &&
            u.includes('offset=0') &&
            u.includes('rating=pg-13')
        )
      ).toBe(true);
      expect(screen.getByTestId('giphy-count-label')).toHaveTextContent('24');

      // Load More (+24) appends second page via offset=24
      await user.click(screen.getByTestId('giphy-load-more-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('giphy-count-label')).toHaveTextContent('48');
      });
      expect(fetchedUrls.some((u) => u.includes('offset=24'))).toBe(true);

      // Switch to GIPHY Stickers mode (transparent background endpoint)
      await user.click(screen.getByTestId('giphy-mode-stickers'));
      await waitFor(() => {
        expect(screen.getByTestId('giphy-result-stk-1')).toBeInTheDocument();
      });
      expect(
        fetchedUrls.some((u) => u.includes('/v1/stickers/trending'))
      ).toBe(true);

      // Click quick category chip "Memes"
      await user.click(screen.getByTestId('giphy-cat-memes'));
      await waitFor(() => {
        expect(screen.getByTestId('giphy-result-stk-meme-1')).toBeInTheDocument();
      });
      expect(
        fetchedUrls.some(
          (u) => u.includes('/v1/stickers/search') && u.includes('q=meme')
        )
      ).toBe(true);

      // Switch back to Trending + GIFs -> served from 10-minute cache (NO extra network fetch!)
      const callsBeforeCacheHit = fetchedUrls.length;
      await user.click(screen.getByTestId('giphy-cat-trending'));
      await user.click(screen.getByTestId('giphy-mode-gifs'));
      await waitFor(() => {
        expect(screen.getByTestId('giphy-result-p1-1')).toBeInTheDocument();
      });
      expect(fetchedUrls.length).toBe(callsBeforeCacheHit);

      // Change content rating to G in GIPHY API settings -> fetches with rating=g & persists
      await user.click(screen.getByTestId('giphy-settings-btn'));
      await user.click(screen.getByTestId('giphy-rating-g'));
      await waitFor(() => {
        expect(fetchedUrls.some((u) => u.includes('rating=g'))).toBe(true);
      });
      expect(window.localStorage.getItem('openboard-studio:giphy-rating:v1')).toBe(
        'g'
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('applies unified Highlight Frame, Border/Stroke, Corner Radius, and Shadow/Glow to animated GIFs and Text Boxes', async () => {
    const user = userEvent.setup();
    const board = useDashboardStore.getState().createBoard({
      title: 'Surface Effects Parity Test',
      templateId: 'blank',
    });
    render(<BoardWorkspace board={board} />);
    act(() => {
      useCanvasStore.getState().resetZoom();
    });

    // 1. Stamp an animated GIF -> select -> style with Polaroid frame, Pink dashed border, 24px radius & Neon Glow
    await user.click(screen.getByTestId('stickers-menu-trigger'));
    await user.click(screen.getByTestId('stickers-tab-gifs'));
    await user.click(screen.getByTestId('builtin-gif-gif-rocket-launch'));

    expect(screen.getByTestId('image-effects-panel')).toBeInTheDocument();
    await user.click(screen.getByTestId('image-frame-style-polaroid'));
    await user.click(screen.getByTestId('image-border-swatch-pink'));
    await user.click(screen.getByTestId('image-border-style-dashed'));
    await user.click(screen.getByTestId('image-radius-preset-24'));
    await user.click(screen.getByTestId('image-shadow-glow'));

    const gifObj = Object.values(useBoardDocumentStore.getState().objects).find(
      (o): o is ImageObject => o.type === 'image'
    )!;
    expect(gifObj.frameStyle).toBe('polaroid');
    expect(gifObj.borderColor).toBe('#ec4899');
    expect(gifObj.borderWidth).toBe(3);
    expect(gifObj.borderStyle).toBe('dashed');
    expect(gifObj.cornerRadius).toBe(24);
    expect(gifObj.shadowPreset).toBe('glow');

    // AnimatedMediaOverlay reflects live border, radius, and boxShadow styles on the playing GIF wrapper
    const wrapper = screen.getByTestId('animated-canvas-gif-wrapper');
    expect(wrapper.style.borderRadius).toBe('24px');
    expect(wrapper.style.border).toContain('dashed');
    expect(wrapper.style.boxShadow).toBeTruthy();

    // Reset Effects clears all styling cleanly
    await user.click(screen.getByTestId('image-reset-effects-btn'));
    const resetGif = useBoardDocumentStore.getState().objects[gifObj.id] as ImageObject;
    expect(resetGif.frameStyle).toBe('none');
    expect(resetGif.borderWidth).toBe(0);
    expect(resetGif.shadowPreset).toBe('none');
  });
});
