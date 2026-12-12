import {
  screenToWorld,
  type BrowserDockSide,
  type BrowserObject,
  type BrowserTab,
  type BrowserViewMode,
  type ViewportState,
} from '@openboard/shared';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookmarkPlus,
  Cast,
  ExternalLink,
  Globe,
  GripVertical,
  Home,
  Image as ImageIcon,
  Images,
  Link2,
  Loader2,
  MonitorPlay,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../../api/client';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useBrowserPreferencesStore } from '../../../store/browserPreferencesStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useToastStore } from '../../../store/toastStore';
import {
  clampBrowserPageZoom,
  extractHostLabel,
  isNewTabUrl,
  looksLikeBrowserUrl,
  MAX_BROWSER_TABS,
  normalizeBrowserUrl,
  OPENBOARD_NEWTAB_URL,
  resolveBrowserTabs,
  resolveNativeBrowserInput,
} from '../../../utils/browserTabs';
import { isElectronDesktop } from '../../../utils/desktopBridge';
import { createBrowserObject } from '../../../utils/formatFactories';
import {
  createImageObjectFromUrl,
  OPENBOARD_IMAGE_DRAG_MIME,
} from '../../../utils/imageUpload';
import {
  createObjectId,
  createStickyNote,
  createTextObject,
} from '../../../utils/templateObjects';
import {
  BrowserBookmarksBar,
  OmniboxBookmarkStar,
} from './BrowserBookmarksBar';
import { BrowserNewTabPage } from './BrowserNewTabPage';
import { ChromeMirrorPane } from './ChromeMirrorPane';
import {
  ElectronWebviewPane,
  type ElectronTabMeta,
} from './ElectronWebviewPane';
import { FormatWidgetFrame } from './FormatWidgetFrame';
import {
  LiveChromiumPane,
  type LiveChromiumMeta,
  type LiveChromiumPaneHandle,
} from './LiveChromiumPane';

interface BrowserFormatWidgetProps {
  object: BrowserObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

interface SearchImageItem {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  source: string;
  pageUrl?: string;
}

interface InspectedWebPage {
  url: string;
  finalUrl: string;
  embedUrl: string;
  embeddable: boolean;
  embedBlockReason?: string;
  title: string;
  description: string;
  siteName: string;
  faviconUrl?: string;
  images: Array<{ url: string; alt: string; width?: number; height?: number }>;
}

const QUICK_MEDIA_TOPICS = [
  { label: 'Pemandangan', query: 'scenic mountain landscape nature' },
  { label: 'UI Design', query: 'modern web interface dashboard design' },
  { label: 'Arsitektur', query: 'minimalist modern architecture building' },
  { label: 'Ilustrasi', query: 'vintage botanical illustration poster' },
  { label: 'Kopi & Kafe', query: 'aesthetic coffee shop interior' },
  { label: 'Teknologi', query: 'futuristic neon workspace technology' },
  { label: 'Space', query: 'galaxy nebula space photography' },
  { label: 'Interior', query: 'scandinavian living room interior' },
] as const;

const mediaSearchCache = new Map<
  string,
  { items: SearchImageItem[]; hasMore: boolean }
>();

export const BrowserFormatWidget: React.FC<BrowserFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const searchEngines = useBrowserPreferencesStore((s) => s.searchEngines);
  const defaultSearchEngineId = useBrowserPreferencesStore(
    (s) => s.defaultSearchEngineId
  );
  const boardId = useCanvasStore((s) => s.boardId);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const pushToast = useToastStore((s) => s.pushToast);

  const defaultSearchEngine = useMemo(
    () =>
      searchEngines.find((e) => e.id === defaultSearchEngineId) ??
      searchEngines[0]!,
    [searchEngines, defaultSearchEngineId]
  );

  const viewMode: BrowserViewMode = object.viewMode ?? 'media';
  const isNativeChrome = object.chromeVariant === 'native';
  const dockSide = object.dockSide ?? null;
  const dockWidth = object.dockWidth ?? 480;
  const deviceMode = object.deviceMode ?? 'desktop';
  const pageZoom = clampBrowserPageZoom(object.pageZoom);
  const adBlockEnabled = object.adBlockEnabled ?? true;
  const desktopMode = isElectronDesktop();

  const { tabs, activeTabId, activeTab } = useMemo(
    () => resolveBrowserTabs(object),
    [object]
  );

  const [addressInput, setAddressInput] = useState(() => {
    if (viewMode === 'media') return object.searchQuery || '';
    const initial = activeTab.url || object.url;
    return isNewTabUrl(initial) ? '' : initial;
  });
  const [mediaQuery, setMediaQuery] = useState(
    object.searchQuery || 'aesthetic landscape'
  );
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaItems, setMediaItems] = useState<SearchImageItem[]>([]);
  const [mediaHasMore, setMediaHasMore] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [inspectedPage, setInspectedPage] = useState<InspectedWebPage | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [forceIframe, setForceIframe] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [stampingUrl, setStampingUrl] = useState<string | null>(null);
  const [brokenImageUrls, setBrokenImageUrls] = useState<Record<string, boolean>>({});
  const [liveMeta, setLiveMeta] = useState<LiveChromiumMeta>({
    url: activeTab.url || object.url,
    title: activeTab.title || object.title,
    canGoBack: false,
    canGoForward: false,
    loading: false,
  });
  const livePaneRef = useRef<LiveChromiumPaneHandle | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const stampOffsetRef = useRef(0);

  // Sync omnibox text when switching modes, active tabs, or external URL changes
  useEffect(() => {
    const rawUrl = activeTab.url || object.url;
    setAddressInput(
      viewMode === 'media'
        ? mediaQuery
        : isNewTabUrl(rawUrl)
          ? ''
          : rawUrl
    );
  }, [viewMode, activeTab.url, object.url, mediaQuery]);

  // Fetch visual media search results
  const runMediaSearch = useCallback(
    async (query: string, page: number, append: boolean) => {
      const cleanQ = query.trim() || 'aesthetic landscape';
      const cacheKey = `${cleanQ.toLowerCase()}::${page}`;
      const cached = mediaSearchCache.get(cacheKey);
      if (cached) {
        setMediaItems((prev) =>
          append
            ? [...prev, ...cached.items.filter((i) => !prev.some((p) => p.fullUrl === i.fullUrl))]
            : cached.items
        );
        setMediaHasMore(cached.hasMore);
        setMediaError(null);
        return;
      }

      setMediaLoading(true);
      setMediaError(null);
      try {
        const res = await apiClient.searchWebImages(cleanQ, page);
        mediaSearchCache.set(cacheKey, {
          items: res.items,
          hasMore: res.hasMore,
        });
        setMediaItems((prev) =>
          append
            ? [...prev, ...res.items.filter((i) => !prev.some((p) => p.fullUrl === i.fullUrl))]
            : res.items
        );
        setMediaHasMore(res.hasMore);
      } catch (err) {
        setMediaError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat hasil pencarian gambar.'
        );
      } finally {
        setMediaLoading(false);
      }
    },
    []
  );

  // Inspect a webpage URL for iframe compatibility & extractable public images
  const runInspectUrl = useCallback(async (targetUrl: string) => {
    setInspectLoading(true);
    setInspectError(null);
    setForceIframe(false);
    try {
      const result = await apiClient.inspectWebUrl(targetUrl);
      setInspectedPage(result);
    } catch (err) {
      setInspectedPage(null);
      setInspectError(
        err instanceof Error
          ? err.message
          : 'Gagal memeriksa URL. Pastikan situs publik dan bisa diakses.'
      );
    } finally {
      setInspectLoading(false);
    }
  }, []);

  // Initial load for current mode
  useEffect(() => {
    if (viewMode === 'media' && mediaItems.length === 0 && !mediaLoading) {
      void runMediaSearch(mediaQuery, 1, false);
    }
  }, [viewMode, mediaItems.length, mediaLoading, mediaQuery, runMediaSearch]);

  useEffect(() => {
    if (
      (viewMode === 'web' || viewMode === 'extract') &&
      object.url &&
      inspectedPage?.url !== object.url &&
      !inspectLoading
    ) {
      void runInspectUrl(object.url);
    }
  }, [viewMode, object.url, inspectedPage?.url, inspectLoading, runInspectUrl]);

  const getNextStampWorldPoint = useCallback(
    (preferCenterOffset = false): { x: number; y: number } => {
      const slot = stampOffsetRef.current % 6;
      stampOffsetRef.current += 1;
      const col = slot % 2;
      const row = Math.floor(slot / 2);

      if (dockSide) {
        const vp = useCanvasStore.getState().viewport;
        const sz = useCanvasStore.getState().stageSize;
        const freeLeft = dockSide === 'left' ? 68 + dockWidth + 24 : 76;
        const freeRight = dockSide === 'right' ? dockWidth + 32 : 48;
        const screenCenterX =
          freeLeft + Math.max(160, sz.width - freeLeft - freeRight) / 2;
        const screenCenterY = Math.max(160, sz.height / 2);
        const worldBase = screenToWorld(
          { x: screenCenterX, y: screenCenterY },
          vp
        );
        return {
          x: Math.round(worldBase.x + (col - 0.5) * 230 + (preferCenterOffset ? 0 : 0)),
          y: Math.round(worldBase.y + (row - 1) * 190),
        };
      }

      return {
        x: Math.round(object.x + object.width + (preferCenterOffset ? 210 : 48) + col * 240),
        y: Math.round(object.y + (preferCenterOffset ? 150 : 28) + row * 210),
      };
    },
    [dockSide, dockWidth, object.width, object.x, object.y]
  );

  const updateActiveTabFields = useCallback(
    (patch: Partial<BrowserTab>, alsoUpdateUrl = true) => {
      const nextTabs = tabs.map((t) =>
        t.id === activeTabId ? { ...t, ...patch } : t
      );
      updateObject(
        object.id,
        {
          tabs: nextTabs,
          activeTabId,
          ...(alsoUpdateUrl && patch.url ? { url: patch.url } : {}),
        },
        { recordHistory: false }
      );
    },
    [activeTabId, object.id, tabs, updateObject]
  );

  const navigateToUrl = (rawUrl: string, targetMode: BrowserViewMode = 'web') => {
    const normalized = normalizeBrowserUrl(rawUrl);
    const curHistory = object.history ?? [object.url];
    const curIdx = object.historyIndex ?? curHistory.length - 1;
    const nextHistory = [...curHistory.slice(0, curIdx + 1), normalized].slice(-20);
    const nextTabs = tabs.map((t) =>
      t.id === activeTabId
        ? {
            ...t,
            url: normalized,
            title: extractHostLabel(normalized, t.title),
            ...(isNewTabUrl(normalized) ? { faviconUrl: undefined } : {}),
          }
        : t
    );

    updateObject(
      object.id,
      {
        url: normalized,
        viewMode: targetMode,
        tabs: nextTabs,
        activeTabId,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
      },
      { recordHistory: false }
    );
    setAddressInput(isNewTabUrl(normalized) ? '' : normalized);
    if (targetMode === 'live') {
      livePaneRef.current?.navigate(normalized);
    } else if (!isNewTabUrl(normalized)) {
      setIframeKey((k) => k + 1);
      void runInspectUrl(normalized);
    }
  };

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = addressInput.trim();
    if (!raw) return;

    if (viewMode === 'live') {
      const target = resolveNativeBrowserInput(raw, defaultSearchEngine.urlTemplate);
      const nextTabs = tabs.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              url: target,
              title: extractHostLabel(target, raw.slice(0, 24)),
              ...(isNewTabUrl(target) ? { faviconUrl: undefined } : {}),
            }
          : t
      );
      updateObject(
        object.id,
        { url: target, viewMode: 'live', tabs: nextTabs, activeTabId },
        { recordHistory: false }
      );
      setAddressInput(isNewTabUrl(target) ? '' : target);
      livePaneRef.current?.navigate(target);
      return;
    }

    if (looksLikeBrowserUrl(raw)) {
      navigateToUrl(raw, viewMode === 'extract' ? 'extract' : 'web');
    } else {
      setMediaQuery(raw);
      setMediaPage(1);
      updateObject(
        object.id,
        { viewMode: 'media', searchQuery: raw },
        { recordHistory: false }
      );
      void runMediaSearch(raw, 1, false);
    }
  };

  const handleCreateTab = useCallback(
    (initialUrl = OPENBOARD_NEWTAB_URL, focusAddress = false) => {
      if (!canEdit) return;
      if (tabs.length >= MAX_BROWSER_TABS) {
        pushToast({
          title: `Maksimal ${MAX_BROWSER_TABS} tab per jendela browser`,
          description: 'Lepas (Detach) salah satu tab ke jendela baru atau tutup tab yang tidak terpakai.',
          variant: 'info',
        });
        return;
      }
      const normalized = resolveNativeBrowserInput(
        initialUrl,
        defaultSearchEngine.urlTemplate
      );
      const newTab: BrowserTab = {
        id: createObjectId('tab'),
        title: extractHostLabel(normalized, 'Tab Baru'),
        url: normalized,
      };
      const nextTabs = [...tabs, newTab];
      updateObject(
        object.id,
        {
          tabs: nextTabs,
          activeTabId: newTab.id,
          url: normalized,
          viewMode: isNativeChrome ? 'live' : viewMode,
        },
        { recordHistory: false }
      );
      setAddressInput(isNewTabUrl(normalized) ? '' : normalized);
      if (!desktopMode && viewMode === 'live' && !isNewTabUrl(normalized)) {
        livePaneRef.current?.navigate(normalized);
      }
      if (focusAddress) {
        setTimeout(() => {
          addressInputRef.current?.focus();
          addressInputRef.current?.select();
        }, 40);
      }
    },
    [
      canEdit,
      defaultSearchEngine.urlTemplate,
      desktopMode,
      isNativeChrome,
      object.id,
      pushToast,
      tabs,
      updateObject,
      viewMode,
    ]
  );

  const handleSelectTab = useCallback(
    (tab: BrowserTab) => {
      if (tab.id === activeTabId) return;
      updateObject(
        object.id,
        {
          tabs,
          activeTabId: tab.id,
          url: tab.url,
        },
        { recordHistory: false }
      );
      setAddressInput(isNewTabUrl(tab.url) ? '' : tab.url);
      if (!desktopMode && viewMode === 'live' && !isNewTabUrl(tab.url)) {
        livePaneRef.current?.navigate(tab.url);
      } else if ((viewMode === 'web' || viewMode === 'extract') && !isNewTabUrl(tab.url)) {
        setIframeKey((k) => k + 1);
        void runInspectUrl(tab.url);
      }
    },
    [activeTabId, desktopMode, object.id, runInspectUrl, tabs, updateObject, viewMode]
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      if (!canEdit || tabs.length <= 1) return;
      const idx = tabs.findIndex((t) => t.id === tabId);
      if (idx === -1) return;
      const nextTabs = tabs.filter((t) => t.id !== tabId);
      const nextActive =
        tabId === activeTabId
          ? nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0]!
          : nextTabs.find((t) => t.id === activeTabId) ?? nextTabs[0]!;
      updateObject(
        object.id,
        {
          tabs: nextTabs,
          activeTabId: nextActive.id,
          url: nextActive.url,
        },
        { recordHistory: false }
      );
      setAddressInput(isNewTabUrl(nextActive.url) ? '' : nextActive.url);
      if (
        !desktopMode &&
        viewMode === 'live' &&
        tabId === activeTabId &&
        !isNewTabUrl(nextActive.url)
      ) {
        livePaneRef.current?.navigate(nextActive.url);
      }
    },
    [activeTabId, canEdit, desktopMode, object.id, tabs, updateObject, viewMode]
  );

  const handleDetachTab = useCallback(
    (tab: BrowserTab) => {
      if (!canEdit || tabs.length <= 1) return;
      const nextTabs = tabs.filter((t) => t.id !== tab.id);
      const nextActive =
        tab.id === activeTabId
          ? nextTabs[0]!
          : nextTabs.find((t) => t.id === activeTabId) ?? nextTabs[0]!;

      const spawnPos = dockSide
        ? (() => {
            const center = screenToWorld(
              { x: stageSize.width / 2, y: stageSize.height / 2 },
              viewport
            );
            return { x: Math.round(center.x - 420), y: Math.round(center.y - 290) };
          })()
        : { x: Math.round(object.x + 64), y: Math.round(object.y + 48) };

      const detached = createBrowserObject({
        x: spawnPos.x,
        y: spawnPos.y,
        chromeVariant: 'native',
        viewMode: 'live',
        url: tab.url,
        title: tab.title || 'Native Browser 60fps',
        tabs: [{ ...tab }],
        activeTabId: tab.id,
        deviceMode,
        pageZoom,
        adBlockEnabled,
      });

      updateObject(
        object.id,
        {
          tabs: nextTabs,
          activeTabId: nextActive.id,
          url: nextActive.url,
        },
        { recordHistory: false }
      );
      addObject(detached);
      pushToast({
        title: `Tab "${tab.title.slice(0, 24)}" dilepas ke jendela baru`,
        variant: 'success',
      });
    },
    [
      activeTabId,
      adBlockEnabled,
      addObject,
      canEdit,
      deviceMode,
      dockSide,
      object.id,
      object.x,
      object.y,
      pageZoom,
      pushToast,
      stageSize.height,
      stageSize.width,
      tabs,
      updateObject,
      viewport,
    ]
  );

  const handleToggleDock = useCallback(
    (targetSide: BrowserDockSide | null) => {
      if (!canEdit) return;
      const nextSide: BrowserDockSide | null =
        dockSide === targetSide ? null : targetSide;

      if (nextSide) {
        // Automatically unpin any other browser pinned on the exact same edge
        const allObjects = useBoardDocumentStore.getState().objects;
        for (const other of Object.values(allObjects)) {
          if (
            other.id !== object.id &&
            other.type === 'browser' &&
            other.dockSide === nextSide
          ) {
            updateObject(other.id, { dockSide: null }, { recordHistory: false });
          }
        }
        updateObject(
          object.id,
          { dockSide: nextSide, dockWidth: object.dockWidth ?? 480 },
          { recordHistory: false }
        );
        pushToast({
          title: `Browser di-Pin ke sisi ${nextSide === 'left' ? 'Kiri' : 'Kanan'} (100% tajam)`,
          description: 'Bebas pan & zoom kanvas — browser tetap tajam di pinggir layar.',
          variant: 'success',
        });
      } else {
        // Bring back smoothly into current viewport center so it's immediately visible on canvas
        const vp = useCanvasStore.getState().viewport;
        const sz = useCanvasStore.getState().stageSize;
        const center = screenToWorld({ x: sz.width / 2, y: sz.height / 2 }, vp);
        updateObject(
          object.id,
          {
            dockSide: null,
            x: Math.round(center.x - object.width / 2),
            y: Math.round(center.y - object.height / 2),
          },
          { recordHistory: false }
        );
        pushToast({
          title: 'Browser dilepas kembali ke kanvas',
          variant: 'info',
        });
      }
    },
    [canEdit, dockSide, object.dockWidth, object.height, object.id, object.width, pushToast, updateObject]
  );

  const handleDockWidthChange = useCallback(
    (nextWidth: number, commit: boolean) => {
      updateObject(
        object.id,
        { dockWidth: nextWidth },
        { recordHistory: commit }
      );
    },
    [object.id, updateObject]
  );

  const handleToggleDeviceMode = useCallback(() => {
    const nextMode = deviceMode === 'mobile' ? 'desktop' : 'mobile';
    updateObject(object.id, { deviceMode: nextMode }, { recordHistory: false });
    pushToast({
      title:
        nextMode === 'mobile'
          ? 'Mode Mobile aktif (tampilan HP)'
          : 'Mode Desktop aktif',
      variant: 'info',
    });
  }, [deviceMode, object.id, pushToast, updateObject]);

  const handleChangePageZoom = useCallback(
    (nextZoom: number) => {
      updateObject(
        object.id,
        { pageZoom: clampBrowserPageZoom(nextZoom) },
        { recordHistory: false }
      );
    },
    [object.id, updateObject]
  );

  const handleToggleAdBlock = useCallback(
    (nextEnabled: boolean) => {
      updateObject(
        object.id,
        { adBlockEnabled: nextEnabled },
        { recordHistory: false }
      );
      pushToast({
        title: nextEnabled
          ? 'Ad-Blocker ringan AKTIF'
          : 'Ad-Blocker dimatikan',
        variant: 'info',
      });
    },
    [object.id, pushToast, updateObject]
  );

  const history = object.history ?? [object.url];
  const historyIndex = object.historyIndex ?? history.length - 1;
  const canGoBack = viewMode === 'live' ? liveMeta.canGoBack : historyIndex > 0;
  const canGoForward =
    viewMode === 'live' ? liveMeta.canGoForward : historyIndex < history.length - 1;

  const handleBack = () => {
    if (viewMode === 'live') {
      livePaneRef.current?.goBack();
      return;
    }
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    const nextUrl = history[nextIdx]!;
    updateObject(
      object.id,
      { url: nextUrl, historyIndex: nextIdx, viewMode: 'web' },
      { recordHistory: false }
    );
    void runInspectUrl(nextUrl);
  };

  const handleForward = () => {
    if (viewMode === 'live') {
      livePaneRef.current?.goForward();
      return;
    }
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    const nextUrl = history[nextIdx]!;
    updateObject(
      object.id,
      { url: nextUrl, historyIndex: nextIdx, viewMode: 'web' },
      { recordHistory: false }
    );
    void runInspectUrl(nextUrl);
  };

  const handleAddBookmark = () => {
    if (!canEdit || !object.url) return;
    const existing = object.bookmarks ?? [];
    if (existing.some((b) => b.url === object.url)) {
      pushToast({ title: 'URL sudah ada di Bookmark', variant: 'info' });
      return;
    }
    const activeTitle = viewMode === 'live' ? liveMeta.title : inspectedPage?.title;
    const label =
      activeTitle?.slice(0, 18) ||
      inspectedPage?.siteName ||
      extractHostLabel(object.url, 'Web');
    updateObject(
      object.id,
      { bookmarks: [...existing.slice(0, 9), { label, url: object.url }] },
      { recordHistory: true }
    );
    pushToast({ title: `Bookmark "${label}" disimpan`, variant: 'success' });
  };

  const handleDragImageStart = (
    e: React.DragEvent<HTMLElement>,
    payload: { url: string; alt: string; width?: number; height?: number }
  ) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData(OPENBOARD_IMAGE_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/uri-list', payload.url);
    e.dataTransfer.setData(
      'text/html',
      `<img src="${payload.url}" alt="${payload.alt.replace(/"/g, '&quot;')}" />`
    );
  };

  const handleStampImageToCanvas = async (payload: {
    url: string;
    fallbackDataUrl?: string;
    alt: string;
    width?: number;
    height?: number;
  }) => {
    if (!canEdit) return;
    setStampingUrl(payload.url);
    try {
      const worldCenter = getNextStampWorldPoint(true);
      const imgObj = await createImageObjectFromUrl({
        url: payload.url,
        fallbackDataUrl: payload.fallbackDataUrl,
        alt: payload.alt,
        fallbackWidth: payload.width,
        fallbackHeight: payload.height,
        worldCenter,
        boardId: boardId ?? undefined,
      });
      addObject(imgObj);
      pushToast({
        title: `Foto "${imgObj.alt.slice(0, 28)}" ditempel ke kanvas`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal mengimpor foto ke kanvas',
        variant: 'error',
      });
    } finally {
      setStampingUrl(null);
    }
  };

  const handleStampTextToCanvas = useCallback(
    (payload: {
      text: string;
      kind: 'sticky' | 'text';
      sourceUrl: string;
      sourceTitle: string;
    }) => {
      if (!canEdit) return;
      const cleanText = payload.text.trim();
      if (!cleanText) return;
      const pt = getNextStampWorldPoint(false);
      const host = extractHostLabel(payload.sourceUrl, 'Web');

      if (payload.kind === 'sticky') {
        const isLong = cleanText.length > 180;
        const note = createStickyNote({
          x: pt.x,
          y: pt.y,
          stickyShape: isLong ? 'tall' : 'wide',
          width: isLong ? 280 : 272,
          height: isLong ? 260 : 180,
          stickyStyle: 'paper',
          fill: '#fef08a',
          textColor: '#422006',
          headerBadge: `🌐 ${host}`,
          text: cleanText.slice(0, 1200),
        });
        addObject(note);
        pushToast({
          title: 'Teks dikirim ke Sticky Note di kanvas',
          variant: 'success',
        });
      } else {
        const estimatedLines = Math.max(2, Math.ceil(cleanText.length / 44));
        const textObj = createTextObject({
          x: pt.x,
          y: pt.y,
          width: 360,
          height: Math.min(420, Math.max(68, estimatedLines * 24 + 20)),
          text: cleanText.slice(0, 2000),
          fontSize: 16,
          backgroundColor: '#ffffff',
          backgroundStyle: 'pill',
          backgroundOpacity: 0.92,
          textColor: '#0f172a',
        });
        addObject(textObj);
        pushToast({
          title: 'Teks dikirim ke Text Box di kanvas',
          variant: 'success',
        });
      }
    },
    [addObject, canEdit, getNextStampWorldPoint, pushToast]
  );

  const handleElectronMetaChange = useCallback(
    (meta: ElectronTabMeta) => {
      const isCurrentTab = meta.tabId === activeTabId;
      if (isCurrentTab) {
        setLiveMeta(meta);
      }
      const existing = tabs.find((t) => t.id === meta.tabId);
      if (!existing) return;
      const nextTitle =
        meta.title?.trim() && meta.title !== meta.url
          ? meta.title.trim().slice(0, 48)
          : extractHostLabel(meta.url || existing.url, existing.title);
      const urlChanged = Boolean(meta.url && meta.url !== existing.url);
      const titleChanged = nextTitle !== existing.title;
      const faviconChanged = Boolean(
        meta.faviconUrl && meta.faviconUrl !== existing.faviconUrl
      );

      if (urlChanged || titleChanged || faviconChanged) {
        const nextTabs = tabs.map((t) =>
          t.id === meta.tabId
            ? {
                ...t,
                url: meta.url || t.url,
                title: nextTitle,
                faviconUrl: meta.faviconUrl ?? t.faviconUrl,
              }
            : t
        );
        updateObject(
          object.id,
          {
            tabs: nextTabs,
            ...(isCurrentTab && meta.url ? { url: meta.url } : {}),
          },
          { recordHistory: false }
        );
      }
    },
    [activeTabId, object.id, tabs, updateObject]
  );

  const handleLiveMetaChange = useCallback(
    (meta: LiveChromiumMeta) => {
      setLiveMeta(meta);
      if (meta.url && meta.url !== activeTab.url) {
        updateActiveTabFields({
          url: meta.url,
          title:
            meta.title?.trim().slice(0, 48) ||
            extractHostLabel(meta.url, activeTab.title),
        });
      }
    },
    [activeTab.title, activeTab.url, updateActiveTabFields]
  );

  const handleLiveImagesExtracted = useCallback(
    (payload: {
      url: string;
      title: string;
      images: Array<{ url: string; alt: string; width: number; height: number }>;
    }) => {
      const host = extractHostLabel(payload.url, 'Live Web');
      setInspectedPage({
        url: payload.url,
        finalUrl: payload.url,
        embedUrl: payload.url,
        embeddable: true,
        title: payload.title || host,
        description: `Diekstrak langsung dari halaman browser (${payload.images.length} gambar siap diseret ke kanvas).`,
        siteName: host,
        images: payload.images,
      });
      if (payload.images.length === 0) {
        pushToast({
          title: 'Belum ada foto besar yang terlihat di halaman ini',
          variant: 'info',
        });
        return;
      }
      updateObject(object.id, { viewMode: 'extract' }, { recordHistory: false });
      pushToast({
        title: `${payload.images.length} foto siap diseret ke kanvas!`,
        variant: 'success',
      });
    },
    [object.id, pushToast, updateObject]
  );

  const handleStampLinkCard = () => {
    if (!canEdit) return;
    const currentUrl = activeTab.url || object.url;
    const title = (viewMode === 'live' ? liveMeta.title : inspectedPage?.title) || currentUrl;
    const desc =
      viewMode !== 'live' && inspectedPage?.description
        ? `\n${inspectedPage.description.slice(0, 120)}`
        : '';
    const siteHost =
      viewMode === 'live'
        ? extractHostLabel(currentUrl, 'Live Web')
        : inspectedPage?.siteName || extractHostLabel(currentUrl, 'Web Link');
    const pt = getNextStampWorldPoint(false);
    const note = createStickyNote({
      x: pt.x,
      y: pt.y,
      stickyShape: 'wide',
      stickyStyle: 'paper',
      fill: '#eef2ff',
      textColor: '#1e1b4b',
      headerBadge: `🌐 ${siteHost}`,
      text: `${title}${desc}\n\n${currentUrl}`,
    });
    addObject(note);
    pushToast({ title: 'Kartu referensi link ditambahkan ke kanvas', variant: 'success' });
  };

  const handleStampMoodboardBatch = async () => {
    if (!canEdit || !inspectedPage || inspectedPage.images.length === 0) return;
    const batch = inspectedPage.images.slice(0, 6);
    setStampingUrl('batch');
    let added = 0;
    const basePt = getNextStampWorldPoint(true);
    for (let i = 0; i < batch.length; i += 1) {
      const item = batch[i]!;
      const col = i % 3;
      const row = Math.floor(i / 3);
      try {
        const imgObj = await createImageObjectFromUrl({
          url: item.url,
          alt: item.alt,
          fallbackWidth: item.width,
          fallbackHeight: item.height,
          worldCenter: {
            x: Math.round(basePt.x + col * 240),
            y: Math.round(basePt.y + row * 220),
          },
          boardId: boardId ?? undefined,
        });
        addObject(imgObj, { select: false });
        added += 1;
      } catch {
        // Skip broken individual image
      }
    }
    setStampingUrl(null);
    if (added > 0) {
      pushToast({
        title: `Moodboard: ${added} foto ditempel ke kanvas!`,
        variant: 'success',
      });
    }
  };

  const switchMode = (nextMode: BrowserViewMode) => {
    updateObject(object.id, { viewMode: nextMode }, { recordHistory: false });
  };

  const bookmarks = object.bookmarks ?? [];
  const activeEmbedUrl = inspectedPage?.embedUrl || activeTab.url || object.url;
  const showMultiTabStrip = isNativeChrome || viewMode === 'live' || tabs.length > 1;

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      accentColor={isNativeChrome ? '#10b981' : '#0ea5e9'}
      minWidth={440}
      minHeight={360}
      dockSide={dockSide}
      dockWidth={dockWidth}
      onDockWidthChange={handleDockWidthChange}
      icon={
        isNativeChrome ? (
          <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
        )
      }
      badge={
        dockSide ? (
          <span
            data-testid="browser-pinned-badge"
            className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
          >
            <Pin className="h-2.5 w-2.5" />
            PINNED · 100%
          </span>
        ) : isNativeChrome ? (
          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            {desktopMode ? 'NATIVE 60 FPS' : 'LIVE BROWSER'}
          </span>
        ) : (
          <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
            DRAG TO CANVAS
          </span>
        )
      }
      headerActions={
        <div className="flex items-center gap-0.5">
          {canEdit && (
            <>
              <button
                type="button"
                data-testid="browser-dock-left-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleDock('left');
                }}
                title={
                  dockSide === 'left'
                    ? 'Lepas Pin Kiri kembali ke kanvas'
                    : 'Pin / Dock ke sisi kiri layar (tetap 100% tajam saat kanvas di-zoom)'
                }
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                  dockSide === 'left'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700'
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="browser-dock-right-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleDock('right');
                }}
                title={
                  dockSide === 'right'
                    ? 'Lepas Pin Kanan kembali ke kanvas'
                    : 'Pin / Dock ke sisi kanan layar (tetap 100% tajam saat kanvas di-zoom)'
                }
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                  dockSide === 'right'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700'
                }`}
              >
                <PanelRight className="h-3.5 w-3.5" />
              </button>
              {dockSide && (
                <button
                  type="button"
                  data-testid="browser-undock-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleDock(null);
                  }}
                  title="Lepas dari pinggir layar kembali ke kanvas"
                  className="inline-flex h-6 items-center gap-1 rounded-md bg-slate-200/80 px-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                >
                  <PinOff className="h-3 w-3" />
                  Lepas
                </button>
              )}
            </>
          )}
          {!isNewTabUrl(activeTab.url || object.url) && (
            <a
              href={activeTab.url || object.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Buka URL di tab browser luar"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      }
    >
      <div
        data-testid="browser-widget-body"
        onWheel={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(OPENBOARD_IMAGE_DRAG_MIME)) {
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.types.includes(OPENBOARD_IMAGE_DRAG_MIME)) {
            e.stopPropagation();
          }
        }}
        className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-950/60"
      >
        {/* Chrome-Style Multi-Tab Strip (auto-saved per board!) */}
        {showMultiTabStrip && (
          <div
            data-testid="browser-tab-strip"
            className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/80 bg-slate-100/95 px-2 pt-1.5 pb-1 dark:border-slate-800 dark:bg-slate-950/90"
          >
            {tabs.map((tab) => {
              const isTabActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  data-testid={`browser-tab-item-${tab.id}`}
                  data-active={isTabActive ? 'true' : 'false'}
                  onClick={() => handleSelectTab(tab)}
                  role="tab"
                  aria-selected={isTabActive}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectTab(tab);
                    }
                  }}
                  title={tab.url}
                  className={`group flex max-w-[190px] min-w-[96px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg border px-2 py-1 text-[11px] transition-colors select-none ${
                    isTabActive
                      ? 'border-slate-200 bg-white font-semibold text-slate-900 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                      : 'border-transparent bg-slate-200/55 text-slate-600 hover:bg-slate-200/90 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.faviconUrl ? (
                    <img
                      src={tab.faviconUrl}
                      alt=""
                      className="h-3 w-3 shrink-0 rounded-2xs object-contain"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Globe className="h-3 w-3 shrink-0 text-emerald-500/80" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{tab.title}</span>
                  {canEdit && tabs.length > 1 && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        data-testid={`browser-tab-detach-${tab.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDetachTab(tab);
                        }}
                        title="Lepas tab ini menjadi jendela browser terpisah di kanvas"
                        className="hidden rounded p-0.5 text-slate-400 group-hover:inline-flex hover:bg-emerald-100 hover:text-emerald-700 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-300"
                      >
                        <ArrowUpRight className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        data-testid={`browser-tab-close-${tab.id}`}
                        aria-label={`Tutup tab ${tab.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCloseTab(tab.id);
                        }}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {canEdit && (
              <button
                type="button"
                data-testid="browser-new-tab-btn"
                onClick={() => handleCreateTab(OPENBOARD_NEWTAB_URL, false)}
                title="Buka Tab Baru (Wallpaper & Search Engine)"
                aria-label="New browser tab"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Browser Navigation + Smart Omnibox Bar */}
        <div className="flex items-center gap-1.5 border-b border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={handleBack}
            title="Kembali"
            aria-label="Browser back"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-35 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={handleForward}
            title="Maju"
            aria-label="Browser forward"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-35 dark:hover:bg-slate-800"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'media') {
                mediaSearchCache.delete(`${mediaQuery.toLowerCase()}::1`);
                void runMediaSearch(mediaQuery, 1, false);
              } else if (viewMode === 'live') {
                livePaneRef.current?.reload();
              } else if (viewMode === 'mirror') {
                // Mirror stream refreshes continuously from Chrome
              } else {
                setIframeKey((k) => k + 1);
                void runInspectUrl(activeTab.url || object.url);
              }
            }}
            title="Muat ulang"
            aria-label="Browser reload"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                mediaLoading || inspectLoading || (viewMode === 'live' && liveMeta.loading)
                  ? 'animate-spin text-emerald-500'
                  : ''
              }`}
            />
          </button>

          {(isNativeChrome || viewMode === 'live') && (
            <button
              type="button"
              data-testid="browser-home-btn"
              onClick={() => navigateToUrl(OPENBOARD_NEWTAB_URL, 'live')}
              title="Beranda / New Tab (Wallpaper & Search Engine)"
              aria-label="Browser home"
              className={`rounded-lg p-1 transition-colors ${
                isNewTabUrl(activeTab.url || object.url)
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
            </button>
          )}

          <form onSubmit={handleOmniboxSubmit} className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              ref={addressInputRef}
              type="text"
              data-testid="browser-address-input"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder={
                viewMode === 'live'
                  ? `Ketik URL atau cari di ${defaultSearchEngine.name} lalu Enter`
                  : 'Ketik kata kunci foto atau tempel URL (https://...) lalu Enter'
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1 pr-20 pl-8 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="absolute right-1 flex items-center gap-0.5">
              {canEdit && (
                <OmniboxBookmarkStar
                  url={activeTab.url || object.url}
                  title={
                    liveMeta.title ||
                    inspectedPage?.title ||
                    activeTab.title ||
                    object.title
                  }
                />
              )}
              <button
                type="submit"
                data-testid="browser-go-btn"
                className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold text-white ${
                  isNativeChrome
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                Buka
              </button>
            </div>
          </form>

          {canEdit && !isNativeChrome && (
            <button
              type="button"
              onClick={handleAddBookmark}
              title="Simpan URL ke Bookmark Cepat kartu ini"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Clean Native Mode: return strip if user temporarily entered Extract/Mirror, otherwise Chrome-style Global Bookmarks Bar */}
        {isNativeChrome ? (
          viewMode !== 'live' ? (
            <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-50 px-2.5 py-1.5 text-[11px] dark:bg-emerald-950/60">
              <button
                type="button"
                data-testid="native-browser-return-live-btn"
                onClick={() => switchMode('live')}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
              >
                <ArrowLeft className="h-3 w-3" />
                Kembali ke {desktopMode ? 'Native 60fps' : 'Live Browser'}
              </button>
              <span className="truncate text-[10px] text-emerald-800 dark:text-emerald-200">
                {viewMode === 'extract'
                  ? 'Mode Ekstrak Foto — seret gambar langsung ke kanvas'
                  : 'Mode Mirror Chrome'}
              </span>
            </div>
          ) : (
            <BrowserBookmarksBar
              onNavigate={(url) => navigateToUrl(url, 'live')}
              currentUrl={activeTab.url || object.url}
              currentTitle={liveMeta.title || activeTab.title}
            />
          )
        ) : (
          /* Smart Web Browser Mode Switcher Tabs + Quick Bookmarks */
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                data-testid="browser-tab-media"
                onClick={() => switchMode('media')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'media'
                    ? 'bg-white text-sky-700 shadow-xs dark:bg-slate-700 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Images className="h-3 w-3" />
                Cari Foto
              </button>
              <button
                type="button"
                data-testid="browser-tab-live"
                onClick={() => switchMode('live')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'live'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-700 dark:text-emerald-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {desktopMode ? 'Native 60fps' : 'Live Chromium'}
              </button>
              <button
                type="button"
                data-testid="browser-tab-mirror"
                onClick={() => switchMode('mirror')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'mirror'
                    ? 'bg-white text-violet-700 shadow-xs dark:bg-slate-700 dark:text-violet-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Cast className="h-3 w-3" />
                Mirror Chrome
              </button>
              <button
                type="button"
                data-testid="browser-tab-web"
                onClick={() => switchMode('web')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'web'
                    ? 'bg-white text-sky-700 shadow-xs dark:bg-slate-700 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Globe className="h-3 w-3" />
                Iframe
              </button>
              <button
                type="button"
                data-testid="browser-tab-extract"
                onClick={() => switchMode('extract')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  viewMode === 'extract'
                    ? 'bg-white text-sky-700 shadow-xs dark:bg-slate-700 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Ekstrak URL
                {inspectedPage && inspectedPage.images.length > 0 && (
                  <span className="font-mono-num rounded-full bg-sky-100 px-1.5 text-[9px] text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                    {inspectedPage.images.length}
                  </span>
                )}
              </button>
            </div>

            {/* Bookmark Chips */}
            <div className="flex flex-wrap items-center gap-1">
              {bookmarks.slice(0, 5).map((bm) => (
                <span
                  key={bm.url}
                  className="group inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const prefersLive =
                        viewMode === 'live' ||
                        /(google\.com|pinterest\.com|instagram\.com|dribbble\.com|behance\.net|x\.com)/i.test(
                          bm.url
                        );
                      navigateToUrl(bm.url, prefersLive ? 'live' : 'web');
                    }}
                    className="hover:text-sky-600"
                  >
                    {bm.label}
                  </button>
                  {canEdit && bookmarks.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove bookmark ${bm.label}`}
                      onClick={() =>
                        updateObject(
                          object.id,
                          { bookmarks: bookmarks.filter((b) => b.url !== bm.url) },
                          { recordHistory: true }
                        )
                      }
                      className="hidden text-slate-400 group-hover:inline hover:text-rose-500"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* TAB 1: Visual Media Search (Drag & Drop directly to Infinite Canvas!) */}
        {viewMode === 'media' && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Topic Quick Chips */}
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-white/80 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/40">
              {QUICK_MEDIA_TOPICS.map((topic) => (
                <button
                  key={topic.label}
                  type="button"
                  onClick={() => {
                    setMediaQuery(topic.query);
                    setAddressInput(topic.query);
                    setMediaPage(1);
                    updateObject(
                      object.id,
                      { searchQuery: topic.query },
                      { recordHistory: false }
                    );
                    void runMediaSearch(topic.query, 1, false);
                  }}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    mediaQuery === topic.query
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-sky-50 hover:text-sky-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {topic.label}
                </button>
              ))}
            </div>

            {/* Draggable Photo Grid */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <p className="mb-2 flex items-center justify-between text-[10px] text-slate-500">
                <span>
                  Seret (<strong>Drag &amp; Drop</strong>) foto langsung keluar jendela ke kanvas, atau klik <strong>+ Kanvas</strong>.
                </span>
                <span className="font-mono-num text-slate-400">
                  {mediaItems.length} hasil
                </span>
              </p>

              {mediaError && (
                <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                  {mediaError}
                </div>
              )}

              {mediaLoading && mediaItems.length === 0 ? (
                <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                  Mencari foto referensi publik...
                </div>
              ) : mediaItems.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 p-4 text-center dark:border-slate-700">
                  <ImageIcon className="h-6 w-6 text-slate-300" />
                  <p className="text-xs font-medium text-slate-500">
                    Belum ada foto ditemukan untuk &ldquo;{mediaQuery}&rdquo;.
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Coba kata kunci bahasa Inggris (mis. &ldquo;mountain sunset&rdquo;) atau tempel URL web di kolom alamat atas.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    data-testid="browser-media-grid"
                    className="grid grid-cols-3 gap-2.5 sm:grid-cols-4"
                  >
                    {mediaItems
                      .filter((item) => !brokenImageUrls[item.thumbUrl])
                      .map((item) => (
                      <div
                        key={item.id}
                        data-testid={`browser-media-card-${item.id}`}
                        draggable={canEdit}
                        onDragStart={(e) =>
                          handleDragImageStart(e, {
                            url: item.fullUrl,
                            alt: item.title,
                            width: item.width,
                            height: item.height,
                          })
                        }
                        className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-sky-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                          <img
                            src={item.thumbUrl}
                            alt={item.title}
                            loading="lazy"
                            onError={() =>
                              setBrokenImageUrls((prev) => ({
                                ...prev,
                                [item.thumbUrl]: true,
                              }))
                            }
                            className="h-full w-full cursor-grab object-cover transition-transform duration-200 group-hover:scale-105 active:cursor-grabbing"
                          />
                          <div className="pointer-events-none absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-full bg-slate-900/75 px-1.5 py-0.5 text-[9px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                            <GripVertical className="h-2.5 w-2.5" />
                            Drag
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              data-testid={`browser-stamp-btn-${item.id}`}
                              disabled={stampingUrl === item.fullUrl}
                              onClick={() =>
                                void handleStampImageToCanvas({
                                  url: item.fullUrl,
                                  alt: item.title,
                                  width: item.width,
                                  height: item.height,
                                })
                              }
                              className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-lg bg-sky-600/95 px-2 py-1 text-[10px] font-semibold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 hover:bg-sky-700 disabled:opacity-60"
                            >
                              {stampingUrl === item.fullUrl ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <Plus className="h-2.5 w-2.5" />
                              )}
                              Kanvas
                            </button>
                          )}
                        </div>
                        <div className="px-2 py-1">
                          <p className="truncate text-[10px] font-medium text-slate-700 dark:text-slate-200">
                            {item.title}
                          </p>
                          <p className="truncate text-[9px] text-slate-400">
                            {item.source}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {mediaHasMore && (
                    <div className="mt-3 flex justify-center">
                      <button
                        type="button"
                        disabled={mediaLoading}
                        onClick={() => {
                          const next = mediaPage + 1;
                          setMediaPage(next);
                          void runMediaSearch(mediaQuery, next, true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {mediaLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Muat Lebih Banyak
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: NATIVE 60 FPS ELECTRON WEBVIEW (Desktop App) OR LIVE CHROMIUM STREAM (Web App) */}
        {viewMode === 'live' &&
          (desktopMode ? (
            <ElectronWebviewPane
              ref={livePaneRef}
              tabs={tabs}
              activeTabId={activeTabId}
              deviceMode={deviceMode}
              pageZoom={pageZoom}
              adBlockEnabled={adBlockEnabled}
              defaultSearchTemplate={defaultSearchEngine.urlTemplate}
              canEdit={canEdit}
              onMetaChange={handleElectronMetaChange}
              onLiveImagesExtracted={handleLiveImagesExtracted}
              onStampImage={handleStampImageToCanvas}
              onStampText={handleStampTextToCanvas}
              onOpenTab={(url) => handleCreateTab(url, false)}
              onStampLinkCard={handleStampLinkCard}
              onToggleDeviceMode={handleToggleDeviceMode}
              onChangePageZoom={handleChangePageZoom}
              onToggleAdBlock={handleToggleAdBlock}
              onSwitchToMirror={() => switchMode('mirror')}
            />
          ) : isNewTabUrl(activeTab.url || object.url) ? (
            <div className="min-h-0 flex-1">
              <BrowserNewTabPage
                onNavigate={(url) => navigateToUrl(url, 'live')}
                compact={deviceMode === 'mobile'}
              />
            </div>
          ) : (
            <LiveChromiumPane
              ref={livePaneRef}
              initialUrl={activeTab.url || object.url || 'https://www.google.com'}
              boardId={boardId}
              canEdit={canEdit}
              onMetaChange={handleLiveMetaChange}
              onLiveImagesExtracted={handleLiveImagesExtracted}
              onStampImage={handleStampImageToCanvas}
              onStampLinkCard={handleStampLinkCard}
              onSwitchToMirror={() => switchMode('mirror')}
            />
          ))}

        {/* TAB 3: LIVE MIRROR TAB / WINDOW CHROME ASLI (60 FPS, 100% Aman untuk Login Gmail/IG/Pinterest!) */}
        {viewMode === 'mirror' && (
          <ChromeMirrorPane
            canEdit={canEdit}
            onStampImage={handleStampImageToCanvas}
          />
        )}

        {/* TAB 4: Lightweight Iframe + Smart Blocked-Site Fallback */}
        {viewMode === 'web' && (
          <div className="relative flex min-h-0 flex-1 flex-col">
            {inspectLoading && !inspectedPage ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Memeriksa halaman &amp; dukungan embed...
              </div>
            ) : inspectedPage && !inspectedPage.embeddable && !forceIframe ? (
              <div
                data-testid="browser-embed-blocked-fallback"
                className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div className="max-w-md space-y-1">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {inspectedPage.title}
                  </h4>
                  {inspectedPage.description && (
                    <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                      {inspectedPage.description}
                    </p>
                  )}
                  <p className="pt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    {inspectedPage.embedBlockReason ||
                      'Situs ini membatasi tampilan iframe langsung di dalam web lain.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-testid="browser-open-live-chromium-btn"
                    onClick={() => switchMode('live')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:from-emerald-500 hover:to-sky-500"
                  >
                    <MonitorPlay className="h-3.5 w-3.5" />
                    {desktopMode
                      ? 'Buka di Native Browser (60 FPS)'
                      : 'Buka di Live Chromium (Anti-Blokir)'}
                  </button>
                  {inspectedPage.images.length > 0 && (
                    <button
                      type="button"
                      data-testid="browser-goto-extract-btn"
                      onClick={() => switchMode('extract')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-700"
                    >
                      <Images className="h-3.5 w-3.5" />
                      Lihat &amp; Drag {inspectedPage.images.length} Foto
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleStampLinkCard}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Tempel Kartu Link
                    </button>
                  )}
                  <a
                    href={inspectedPage.finalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka di Tab Baru
                  </a>
                </div>

                <p className="max-w-sm text-[10px] text-slate-400">
                  Tips: Jika dibuka di jendela Chrome/Edge sebelah (split-screen), kamu juga bisa langsung <strong>drag &amp; drop foto</strong> dari tab tersebut ke kanvas OpenBoard Studio!
                </p>

                <button
                  type="button"
                  onClick={() => setForceIframe(true)}
                  className="text-[10px] font-medium text-slate-400 underline hover:text-slate-600"
                >
                  Tetap coba muat iframe
                </button>
              </div>
            ) : (
              <>
                <iframe
                  key={`${iframeKey}-${activeEmbedUrl}`}
                  src={activeEmbedUrl}
                  title={object.title}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="min-h-0 w-full flex-1 border-0 bg-white"
                />
                {/* Smart companion footer strip: extract & drag photos from this live webpage! */}
                <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                  <span className="truncate text-slate-500">
                    {inspectedPage
                      ? `${inspectedPage.siteName} · ${inspectedPage.images.length} gambar siap diseret`
                      : object.url}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => switchMode('live')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <MonitorPlay className="h-3 w-3" />
                      Live Chromium
                    </button>
                    {inspectedPage && inspectedPage.images.length > 0 && (
                      <button
                        type="button"
                        onClick={() => switchMode('extract')}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-500/20 dark:text-sky-300"
                      >
                        <Images className="h-3 w-3" />
                        Drag Foto ({inspectedPage.images.length})
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={handleStampLinkCard}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        <Link2 className="h-3 w-3" />
                        Link Card
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: Webpage URL Media Extractor (Drag ANY extracted image straight to canvas!) */}
        {viewMode === 'extract' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {inspectLoading ? (
              <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Mengekstrak metadata &amp; gambar publik dari halaman...
              </div>
            ) : inspectError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {inspectError}
              </div>
            ) : !inspectedPage ? (
              <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 p-4 text-center dark:border-slate-700">
                <Link2 className="h-6 w-6 text-slate-300" />
                <p className="text-xs font-medium text-slate-500">
                  Tempel URL halaman web di kolom alamat atas lalu tekan Enter.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Webpage Summary Card */}
                <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-700 dark:bg-slate-900">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {inspectedPage.faviconUrl && (
                        <img
                          src={inspectedPage.faviconUrl}
                          alt=""
                          className="h-4 w-4 rounded-xs object-contain"
                        />
                      )}
                      <span className="text-[10px] font-semibold tracking-wide text-sky-600 uppercase dark:text-sky-400">
                        {inspectedPage.siteName}
                      </span>
                    </div>
                    <h4 className="mt-0.5 truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                      {inspectedPage.title}
                    </h4>
                    {inspectedPage.description && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {inspectedPage.description}
                      </p>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        onClick={handleStampLinkCard}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Link2 className="h-3 w-3" />
                        Link Card
                      </button>
                      {inspectedPage.images.length > 0 && (
                        <button
                          type="button"
                          disabled={stampingUrl === 'batch'}
                          onClick={() => void handleStampMoodboardBatch()}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                        >
                          {stampingUrl === 'batch' ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          Moodboard (Top 6)
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Extracted Draggable Images Grid */}
                {inspectedPage.images.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                    Tidak ada gambar publik yang dapat diekstrak dari halaman ini.
                  </div>
                ) : (
                  <div
                    data-testid="browser-extracted-grid"
                    className="grid grid-cols-3 gap-2.5 sm:grid-cols-4"
                  >
                    {inspectedPage.images.map((img, idx) => (
                      <div
                        key={`${img.url}-${idx}`}
                        draggable={canEdit}
                        onDragStart={(e) =>
                          handleDragImageStart(e, {
                            url: img.url,
                            alt: img.alt,
                            width: img.width,
                            height: img.height,
                          })
                        }
                        className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-sky-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                          <img
                            src={img.url}
                            alt={img.alt}
                            loading="lazy"
                            className="h-full w-full cursor-grab object-cover group-hover:scale-105 active:cursor-grabbing"
                          />
                          {canEdit && (
                            <button
                              type="button"
                              disabled={stampingUrl === img.url}
                              onClick={() =>
                                void handleStampImageToCanvas({
                                  url: img.url,
                                  alt: img.alt,
                                  width: img.width,
                                  height: img.height,
                                })
                              }
                              className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded-lg bg-sky-600/95 px-2 py-1 text-[10px] font-semibold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 hover:bg-sky-700"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              Kanvas
                            </button>
                          )}
                        </div>
                        <p className="truncate px-2 py-1 text-[10px] text-slate-600 dark:text-slate-300">
                          {img.alt}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </FormatWidgetFrame>
  );
};
