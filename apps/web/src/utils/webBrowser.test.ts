import { describe, expect, it } from 'vitest';
import { shouldBlockAdRequest } from '../../../desktop/src/adBlocker';
import {
  computeDwmCompensatedRect,
  parseHwndFromCaptureSourceId,
} from '../../../desktop/src/winWindowMath';
import { mapOverlaySelectionToVideoCrop } from '../components/workspace/formats/ChromeMirrorPane';
import {
  ALT_GRAB_CONSOLE_PREFIX,
  clampBrowserPageZoom,
  isNewTabUrl,
  OPENBOARD_NEWTAB_URL,
  parseAltGrabConsoleMessage,
  resolveBrowserTabs,
  resolveNativeBrowserInput,
  stepBrowserPageZoom,
} from './browserTabs';
import {
  buildSearchEngineUrl,
  exportChromeBookmarksHtml,
  parseChromeBookmarksHtml,
  useBrowserPreferencesStore,
} from '../store/browserPreferencesStore';
import { getOpenBoardDesktopBridge, isElectronDesktop } from './desktopBridge';
import { generateBoardMarkdown, generateBoardSvg } from './exportImport';
import {
  createBrowserObject,
  createDesktopAppObject,
  createVideoObject,
} from './formatFactories';
import {
  formatVideoTimestamp,
  isLocalVideoFile,
  parseVideoSourceUrl,
} from './videoUpload';
import {
  extractDroppedWebImagePayload,
  OPENBOARD_IMAGE_DRAG_MIME,
} from './imageUpload';

function makeMockDataTransfer(map: Record<string, string>): DataTransfer {
  return {
    types: Object.keys(map),
    getData: (type: string) => map[type] ?? '',
  } as unknown as DataTransfer;
}

describe('In-Canvas Smart Web Browser & Universal Image Drag-and-Drop', () => {
  it('extracts dragged images from the In-Canvas Browser, external Chrome/Edge HTML, and direct image URLs', () => {
    // 1. Native In-Canvas Smart Web Browser drag
    const dt1 = makeMockDataTransfer({
      [OPENBOARD_IMAGE_DRAG_MIME]: JSON.stringify({
        url: 'https://upload.wikimedia.org/sample.jpg',
        alt: 'Mountain Peak',
        width: 800,
        height: 600,
      }),
    });
    expect(extractDroppedWebImagePayload(dt1)).toEqual({
      url: 'https://upload.wikimedia.org/sample.jpg',
      alt: 'Mountain Peak',
      width: 800,
      height: 600,
    });

    // 2. External Chrome / Edge tab drag (text/html <img>)
    const dt2 = makeMockDataTransfer({
      'text/html':
        '<a href="https://pinterest.com"><img src="https://i.pinimg.com/736x/demo.jpg?w=600&amp;q=80" alt="Aesthetic Room" /></a>',
    });
    expect(extractDroppedWebImagePayload(dt2)).toEqual({
      url: 'https://i.pinimg.com/736x/demo.jpg?w=600&q=80',
      alt: 'Aesthetic Room',
    });

    // 3. Direct image URL in text/uri-list
    const dt3 = makeMockDataTransfer({
      'text/uri-list': 'https://cdn.example.com/posters/neon.webp',
    });
    expect(extractDroppedWebImagePayload(dt3)).toEqual({
      url: 'https://cdn.example.com/posters/neon.webp',
      alt: 'neon.webp',
    });

    // 4. Live Chromium drag payload carrying anti-403 fallbackDataUrl
    const dtLive = makeMockDataTransfer({
      [OPENBOARD_IMAGE_DRAG_MIME]: JSON.stringify({
        url: 'https://scontent.example.com/protected.jpg',
        fallbackDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        alt: 'Live Grabbed Photo',
        width: 400,
        height: 300,
      }),
    });
    expect(extractDroppedWebImagePayload(dtLive)).toEqual({
      url: 'https://scontent.example.com/protected.jpg',
      fallbackDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      alt: 'Live Grabbed Photo',
      width: 400,
      height: 300,
    });

    // 5. Rejects unsafe javascript: or plain non-image text
    const dtUnsafe = makeMockDataTransfer({
      'text/html': '<img src="javascript:alert(1)" />',
      'text/plain': 'just plain text',
    });
    expect(extractDroppedWebImagePayload(dtUnsafe)).toBeNull();
  });

  it('creates a BrowserObject with bookmarks and exports cleanly to SVG', () => {
    const browserObj = createBrowserObject({
      id: 'web-1',
      x: 50,
      y: 80,
      url: 'https://en.wikipedia.org/wiki/Bauhaus',
      viewMode: 'web',
    });
    expect(browserObj.type).toBe('browser');
    expect(browserObj.bookmarks?.length).toBeGreaterThanOrEqual(3);

    const { svg } = generateBoardSvg({ [browserObj.id]: browserObj });
    expect(svg).toContain('Smart Web Browser');
    expect(svg).toContain('https://en.wikipedia.org/wiki/Bauhaus');
  });

  it('maps normalized Snip Area selections onto object-contain mirrored video pixels accurately', () => {
    // 1. Exact aspect ratio match (16:9 container, 1920x1080 video)
    expect(
      mapOverlaySelectionToVideoCrop({
        boxWidth: 960,
        boxHeight: 540,
        videoWidth: 1920,
        videoHeight: 1080,
        selection: { left: 0.25, top: 0.25, width: 0.5, height: 0.5 },
      })
    ).toEqual({ sx: 480, sy: 270, sw: 960, sh: 540 });

    // 2. Vertical letterboxing: 400x400 square stage displaying 800x400 (2:1) video
    // Rendered video spans y=[100..300] (height 200), so top=0.25..0.75 covers the full video height!
    expect(
      mapOverlaySelectionToVideoCrop({
        boxWidth: 400,
        boxHeight: 400,
        videoWidth: 800,
        videoHeight: 400,
        selection: { left: 0, top: 0.25, width: 1, height: 0.5 },
      })
    ).toEqual({ sx: 0, sy: 0, sw: 800, sh: 400 });

    // 3. Rejects tiny accidental micro-clicks
    expect(
      mapOverlaySelectionToVideoCrop({
        boxWidth: 800,
        boxHeight: 600,
        videoWidth: 800,
        videoHeight: 600,
        selection: { left: 0.1, top: 0.1, width: 0.005, height: 0.005 },
      })
    ).toBeNull();
  });

  it('detects web vs Electron Desktop bridge cleanly at runtime', () => {
    expect(isElectronDesktop()).toBe(false);
    expect(getOpenBoardDesktopBridge()).toBeNull();

    (window as unknown as { openboardDesktop?: unknown }).openboardDesktop = {
      isElectron: true,
      platform: 'win32',
      electronVersion: '35.0.0',
      chromeVersion: '134.0.0.0',
      openExternal: async () => true,
      captureWebviewRect: async () => null,
      onWebviewStampImage: () => () => {},
    };
    try {
      expect(isElectronDesktop()).toBe(true);
      expect(getOpenBoardDesktopBridge()?.platform).toBe('win32');
    } finally {
      delete (window as unknown as { openboardDesktop?: unknown }).openboardDesktop;
    }
  });

  it('creates dedicated Native 60fps Browser objects with Multi-Tab, Zoom, Mobile, Pin & AdBlock defaults', () => {
    const nativeObj = createBrowserObject({
      x: 100,
      y: 120,
      chromeVariant: 'native',
      url: 'https://www.pinterest.com',
    });
    expect(nativeObj.chromeVariant).toBe('native');
    expect(nativeObj.viewMode).toBe('live');
    expect(nativeObj.tabs).toHaveLength(1);
    expect(nativeObj.tabs?.[0]?.url).toBe('https://www.pinterest.com');
    expect(nativeObj.activeTabId).toBe(nativeObj.tabs?.[0]?.id);
    expect(nativeObj.dockSide).toBeNull();
    expect(nativeObj.deviceMode).toBe('desktop');
    expect(nativeObj.pageZoom).toBe(1);
    expect(nativeObj.adBlockEnabled).toBe(true);

    // Backward-compatible tab resolution for older saved BrowserObject without `tabs`
    const legacyResolved = resolveBrowserTabs({
      id: 'web-legacy',
      title: 'Smart Web Browser',
      url: 'https://en.wikipedia.org/wiki/Design',
    });
    expect(legacyResolved.tabs).toHaveLength(1);
    expect(legacyResolved.activeTab.url).toBe('https://en.wikipedia.org/wiki/Design');
    expect(legacyResolved.activeTab.title).toBe('en.wikipedia.org');

    // Page zoom clamping & stepping
    expect(clampBrowserPageZoom(0.1)).toBe(0.5);
    expect(clampBrowserPageZoom(4.5)).toBe(2);
    expect(stepBrowserPageZoom(1, 'in')).toBe(1.1);
    expect(stepBrowserPageZoom(1, 'out')).toBe(0.9);
  });

  it('validates nonce-signed Alt+Click Quick-Grab messages and rejects forged or unsafe URLs', () => {
    const token = 'secret-nonce-123';
    const validMsg = `${ALT_GRAB_CONSOLE_PREFIX}${token}:${JSON.stringify({
      url: 'https://i.pinimg.com/736x/sample.jpg',
      alt: 'Moodboard Ref',
      width: 736,
      height: 920,
      rect: { x: 10, y: 20, width: 320, height: 400 },
    })}`;
    expect(parseAltGrabConsoleMessage(validMsg, token)).toEqual({
      url: 'https://i.pinimg.com/736x/sample.jpg',
      alt: 'Moodboard Ref',
      width: 736,
      height: 920,
      rect: { x: 10, y: 20, width: 320, height: 400 },
    });

    // Forged token must be ignored
    expect(parseAltGrabConsoleMessage(validMsg, 'different-nonce')).toBeNull();

    // Unsafe javascript: protocol must be rejected even with matching token
    const unsafeMsg = `${ALT_GRAB_CONSOLE_PREFIX}${token}:${JSON.stringify({
      url: 'javascript:alert(1)',
      alt: 'Bad',
    })}`;
    expect(parseAltGrabConsoleMessage(unsafeMsg, token)).toBeNull();
  });

  it('blocks ad/tracker subresources while preserving mainFrame, auth & media hosts', () => {
    expect(
      shouldBlockAdRequest('https://googleads.g.doubleclick.net/pagead/ads?id=1', 'script')
    ).toBe(true);
    expect(
      shouldBlockAdRequest('https://cdn.taboola.com/libtrc/impl.js', 'script')
    ).toBe(true);
    expect(
      shouldBlockAdRequest('https://example.com/pagead/js/adsbygoogle.js', 'script')
    ).toBe(true);

    // Must never break mainFrame navigations, auth, Pinterest, YouTube, or localhost
    expect(
      shouldBlockAdRequest('https://googleads.g.doubleclick.net/test', 'mainFrame')
    ).toBe(false);
    expect(
      shouldBlockAdRequest('https://accounts.google.com/v3/signin', 'subFrame')
    ).toBe(false);
    expect(
      shouldBlockAdRequest('https://i.pinimg.com/736x/photo.jpg', 'image')
    ).toBe(false);
    expect(
      shouldBlockAdRequest('https://www.youtube.com/watch?v=123', 'xhr')
    ).toBe(false);
    expect(
      shouldBlockAdRequest('http://127.0.0.1:4000/api/v1/health', 'xhr')
    ).toBe(false);
  });

  it('parses Video Reference Card URLs (YouTube, Shorts, Vimeo, direct MP4) & exports VideoObject', () => {
    expect(
      parseVideoSourceUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    ).toEqual({
      sourceKind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0',
      src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      suggestedTitle: 'YouTube Video Ref',
    });

    expect(parseVideoSourceUrl('https://youtu.be/jfKfPfyJRdk')).toMatchObject({
      sourceKind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/jfKfPfyJRdk?rel=0',
    });

    expect(
      parseVideoSourceUrl('https://www.youtube.com/shorts/abcDEF12345')
    ).toMatchObject({
      sourceKind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/abcDEF12345?rel=0',
    });

    expect(parseVideoSourceUrl('https://vimeo.com/76979871')).toMatchObject({
      sourceKind: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/76979871',
    });

    expect(parseVideoSourceUrl('/api/v1/assets/asset-123')).toMatchObject({
      sourceKind: 'file',
      src: '/api/v1/assets/asset-123',
    });

    expect(parseVideoSourceUrl('javascript:alert(1)')).toBeNull();
    expect(formatVideoTimestamp(125.4)).toBe('02:05');
    expect(isLocalVideoFile({ name: 'clip.mp4', type: 'video/mp4' } as File)).toBe(true);
    expect(isLocalVideoFile({ name: 'anim.webm', type: '' } as File)).toBe(true);
    expect(isLocalVideoFile({ name: 'photo.png', type: 'image/png' } as File)).toBe(false);

    const videoObj = createVideoObject({
      id: 'vid-1',
      x: 100,
      y: 120,
      title: 'Walk Cycle Ref',
      src: '/api/v1/assets/asset-123',
      bookmarks: [{ id: 'm1', timeSec: 12, label: 'Contact Pose' }],
    });
    const { svg } = generateBoardSvg({ [videoObj.id]: videoObj });
    expect(svg).toContain('Walk Cycle Ref');
    expect(svg).toContain('Contact Pose');

    const md = generateBoardMarkdown({ title: 'Anim Board', description: '' }, { [videoObj.id]: videoObj });
    expect(md).toContain('Walk Cycle Ref');
    expect(md).toContain('[0:12] Contact Pose');
  });

  it('supports Custom Search Engines, New Tab Wallpaper, and Global Chrome Bookmarks + HTML import/export', () => {
    const store = useBrowserPreferencesStore.getState();
    store.resetToDefaults();

    // 1. Custom Search Engine with {q} and %s templates
    expect(
      buildSearchEngineUrl('https://www.tiktok.com/search?q={q}', 'neon art')
    ).toBe('https://www.tiktok.com/search?q=neon%20art');
    expect(
      buildSearchEngineUrl('https://github.com/search?q=%s', 'whiteboard')
    ).toBe('https://github.com/search?q=whiteboard');

    const addedEngine = store.addSearchEngine({
      name: 'TikTok',
      urlTemplate: 'https://www.tiktok.com/search?q={q}',
      icon: '♪',
      makeDefault: true,
    });
    expect(addedEngine).not.toBeNull();
    expect(useBrowserPreferencesStore.getState().defaultSearchEngineId).toBe(
      addedEngine!.id
    );

    // 2. Omnibox resolution uses custom search template & preserves openboard://newtab
    expect(isNewTabUrl(OPENBOARD_NEWTAB_URL)).toBe(true);
    expect(resolveNativeBrowserInput(OPENBOARD_NEWTAB_URL)).toBe(
      OPENBOARD_NEWTAB_URL
    );
    expect(
      resolveNativeBrowserInput('cyberpunk lighting', addedEngine!.urlTemplate)
    ).toBe('https://www.tiktok.com/search?q=cyberpunk%20lighting');

    // 3. Wallpaper switching & custom tuning
    store.setWallpaperPreset('neon-cyber');
    store.updateWallpaperTuning({ blur: 6, dim: 0.45 });
    expect(useBrowserPreferencesStore.getState().wallpaperPresetId).toBe('neon-cyber');
    expect(useBrowserPreferencesStore.getState().wallpaperBlur).toBe(6);

    // 4. Chrome bookmarks.html import & export + deduplication + XSS URL rejection
    const sampleHtml = `
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Bookmarks Bar</H3>
        <DL><p>
          <DT><A HREF="https://www.figma.com">Figma</A>
          <DT><A HREF="javascript:alert(1)">Evil Script</A>
        </DL><p>
        <DT><H3>Inspirasi 3D</H3>
        <DL><p>
          <DT><A HREF="https://www.artstation.com">ArtStation</A>
          <DT><A HREF="https://www.blender.org">Blender</A>
        </DL><p>
      </DL><p>
    `;
    const parsed = parseChromeBookmarksHtml(sampleHtml);
    expect(parsed.folders).toContain('Inspirasi 3D');
    expect(parsed.bookmarks).toHaveLength(3);
    expect(parsed.bookmarks.some((b) => b.url.startsWith('javascript:'))).toBe(false);

    const stats = useBrowserPreferencesStore.getState().importBookmarksBatch({
      folders: parsed.folders.map((name) => ({ name })),
      bookmarks: parsed.bookmarks,
    });
    expect(stats.addedCount).toBe(3);
    expect(stats.foldersCreated).toBe(1);

    // Re-importing same batch deduplicates cleanly
    const stats2 = useBrowserPreferencesStore.getState().importBookmarksBatch({
      folders: parsed.folders.map((name) => ({ name })),
      bookmarks: parsed.bookmarks,
    });
    expect(stats2.addedCount).toBe(0);
    expect(stats2.skippedCount).toBe(3);

    // Exporting back to Netscape HTML includes imported folders & bookmarks
    const latest = useBrowserPreferencesStore.getState();
    const exportedHtml = exportChromeBookmarksHtml(
      latest.bookmarkFolders,
      latest.bookmarks
    );
    expect(exportedHtml).toContain('Inspirasi 3D');
    expect(exportedHtml).toContain('https://www.artstation.com');

    latest.resetToDefaults();
  });

  it('computes Windows 10/11 DWM border compensation, parses capture HWNDs, and exports DesktopAppObject', () => {
    // 1. Typical Windows 10/11 7px left/right/bottom invisible drop-shadow border
    const compensated = computeDwmCompensatedRect(
      { x: 200, y: 150, width: 700, height: 500 },
      { x: 93, y: 100, width: 814, height: 607 },
      { x: 100, y: 100, width: 800, height: 600 }
    );
    expect(compensated).toEqual({
      x: 193,
      y: 150,
      width: 714,
      height: 507,
    });

    // 2. Parse HWND from Electron desktopCapturer window source IDs
    expect(parseHwndFromCaptureSourceId('window:131842:0')).toBe(131842);
    expect(parseHwndFromCaptureSourceId('screen:0:0')).toBeNull();
    expect(parseHwndFromCaptureSourceId('window:abc:0')).toBeNull();

    // 3. DesktopAppObject factory & SVG / Markdown export
    const appObj = createDesktopAppObject({
      id: 'app-1',
      x: 100,
      y: 120,
      title: 'Blender 4.2',
      processName: 'blender',
      windowTitle: 'scene.blend - Blender',
      displayMode: 'native',
    });
    expect(appObj.type).toBe('desktop_app');
    expect(appObj.displayMode).toBe('native');

    const { svg } = generateBoardSvg({ [appObj.id]: appObj });
    expect(svg).toContain('Blender 4.2');
    expect(svg).toContain('NATIVE');

    const md = generateBoardMarkdown(
      { title: '3D Workspace', description: '' },
      { [appObj.id]: appObj }
    );
    expect(md).toContain('Blender 4.2');
    expect(md).toContain('blender');
  });
});
