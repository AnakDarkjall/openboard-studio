import type { BrowserDeviceMode, BrowserTab } from '@openboard/shared';
import {
  Camera,
  Cast,
  Crop,
  ExternalLink,
  Images,
  Link2,
  Loader2,
  Monitor,
  Shield,
  ShieldAlert,
  ShieldOff,
  Smartphone,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useToastStore } from '../../../store/toastStore';
import {
  buildAltClickQuickGrabScript,
  clampBrowserPageZoom,
  extractHostLabel,
  isNewTabUrl,
  MOBILE_WEBVIEW_USER_AGENT,
  OPENBOARD_NEWTAB_URL,
  parseAltGrabConsoleMessage,
  resolveNativeBrowserInput,
  stepBrowserPageZoom,
} from '../../../utils/browserTabs';
import {
  getOpenBoardDesktopBridge,
  setLastActiveWebviewId,
  type AdBlockerState,
} from '../../../utils/desktopBridge';
import { BrowserNewTabPage } from './BrowserNewTabPage';
import type { LiveChromiumMeta, LiveChromiumPaneHandle } from './LiveChromiumPane';

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  partition: string;
  loadURL: (url: string) => Promise<void>;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getURL: () => string;
  getTitle: () => string;
  getWebContentsId: () => number;
  setZoomFactor: (factor: number) => void;
  executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

interface ElectronConsoleMessageEvent extends Event {
  message?: string;
}

interface ElectronFaviconEvent extends Event {
  favicons?: string[];
}

export interface ElectronTabMeta extends LiveChromiumMeta {
  tabId: string;
  faviconUrl?: string;
}

interface ElectronWebviewPaneProps {
  tabs: BrowserTab[];
  activeTabId: string;
  deviceMode: BrowserDeviceMode;
  pageZoom: number;
  adBlockEnabled: boolean;
  defaultSearchTemplate?: string;
  canEdit: boolean;
  onMetaChange: (meta: ElectronTabMeta) => void;
  onLiveImagesExtracted: (payload: {
    url: string;
    title: string;
    images: Array<{ url: string; alt: string; width: number; height: number }>;
  }) => void;
  onStampImage: (payload: {
    url: string;
    fallbackDataUrl?: string;
    alt: string;
    width?: number;
    height?: number;
  }) => Promise<void> | void;
  onStampText: (payload: {
    text: string;
    kind: 'sticky' | 'text';
    sourceUrl: string;
    sourceTitle: string;
  }) => void;
  onOpenTab: (url: string) => void;
  onStampLinkCard: () => void;
  onToggleDeviceMode: () => void;
  onChangePageZoom: (nextZoom: number) => void;
  onToggleAdBlock: (nextEnabled: boolean) => void;
  onSwitchToMirror?: () => void;
}

interface TabWebviewHandle {
  navigate: (urlOrQuery: string) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  getWebContentsId: () => number | null;
  getWebviewElement: () => ElectronWebviewElement | null;
  getMeta: () => ElectronTabMeta;
  isReady: () => boolean;
  applyDeviceMode: (mode: BrowserDeviceMode, reloadPage: boolean) => Promise<void>;
}

const EXTRACT_LIVE_IMAGES_JS = `(() => {
  const seen = new Set();
  const out = [];
  const push = (rawUrl, alt, w, h) => {
    if (!rawUrl || w < 56 || h < 56) return;
    const trimmed = String(rawUrl).trim();
    if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('javascript:')) return;
    let resolved = trimmed;
    if (!trimmed.startsWith('data:image/')) {
      try {
        const u = new URL(trimmed, window.location.href);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
        resolved = u.toString();
      } catch {
        return;
      }
    }
    if (seen.has(resolved)) return;
    seen.add(resolved);
    out.push({
      url: resolved,
      alt: String(alt || 'Web Photo').trim().slice(0, 100),
      width: Math.round(w),
      height: Math.round(h),
      area: w * h,
    });
  };
  for (const img of Array.from(document.querySelectorAll('img'))) {
    const r = img.getBoundingClientRect();
    const w = Math.max(img.naturalWidth || 0, r.width || 0);
    const h = Math.max(img.naturalHeight || 0, r.height || 0);
    if (r.width < 32 && r.height < 32) continue;
    push(img.currentSrc || img.src, img.alt || img.title || 'Web Photo', w, h);
  }
  for (const el of Array.from(document.querySelectorAll('[style*="background"]')).slice(0, 120)) {
    const bg = window.getComputedStyle(el).backgroundImage;
    const m = bg && bg.match(/url\\(["']?([^"')]+)["']?\\)/i);
    if (!m || !m[1]) continue;
    const r = el.getBoundingClientRect();
    push(m[1], el.getAttribute('aria-label') || 'Web Background Photo', r.width, r.height);
  }
  return out
    .sort((a, b) => b.area - a.area)
    .slice(0, 36)
    .map(({ url, alt, width, height }) => ({ url, alt, width, height }));
})()`;

function createAltGrabNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

interface ElectronTabWebviewProps {
  tab: BrowserTab;
  isActive: boolean;
  deviceMode: BrowserDeviceMode;
  pageZoom: number;
  defaultSearchTemplate?: string;
  canEdit: boolean;
  registerHandle: (tabId: string, handle: TabWebviewHandle | null) => void;
  onTabMetaChange: (meta: ElectronTabMeta) => void;
  onAltGrabImage: (
    webContentsId: number | null,
    payload: {
      url: string;
      alt: string;
      width: number;
      height: number;
      rect?: { x: number; y: number; width: number; height: number };
    }
  ) => void;
}

const ElectronTabWebview: React.FC<ElectronTabWebviewProps> = React.memo(
  function ElectronTabWebview({
    tab,
    isActive,
    deviceMode,
    pageZoom,
    defaultSearchTemplate,
    canEdit,
    registerHandle,
    onTabMetaChange,
    onAltGrabImage,
  }) {
    const bridge = getOpenBoardDesktopBridge();
    const webviewRef = useRef<ElectronWebviewElement | null>(null);
    const [isNewTab, setIsNewTab] = useState<boolean>(() => isNewTabUrl(tab.url));
    const [mountedWebviewSrc, setMountedWebviewSrc] = useState<string | null>(() =>
      isNewTabUrl(tab.url) ? null : resolveNativeBrowserInput(tab.url, defaultSearchTemplate)
    );
    const isNewTabRef = useRef(isNewTab);
    isNewTabRef.current = isNewTab;
    const initialDeviceModeRef = useRef(deviceMode);
    const webContentsIdRef = useRef<number | null>(null);
    const readyRef = useRef(false);
    const loadingRef = useRef(!isNewTabUrl(tab.url));
    const faviconRef = useRef<string | undefined>(tab.faviconUrl);
    const nonceRef = useRef<string>(createAltGrabNonce());
    const lastAppliedDeviceModeRef = useRef<BrowserDeviceMode>(deviceMode);

    const latestPropsRef = useRef({
      tabId: tab.id,
      isActive,
      fallbackUrl: tab.url,
      fallbackTitle: tab.title,
      pageZoom,
      defaultSearchTemplate,
      canEdit,
      onTabMetaChange,
      onAltGrabImage,
    });
    latestPropsRef.current = {
      tabId: tab.id,
      isActive,
      fallbackUrl: tab.url,
      fallbackTitle: tab.title,
      pageZoom,
      defaultSearchTemplate,
      canEdit,
      onTabMetaChange,
      onAltGrabImage,
    };

    const readMeta = useCallback((isLoading: boolean): ElectronTabMeta => {
      const wv = webviewRef.current;
      const p = latestPropsRef.current;
      if (isNewTabRef.current) {
        return {
          tabId: p.tabId,
          url: OPENBOARD_NEWTAB_URL,
          title: 'Tab Baru',
          faviconUrl: undefined,
          canGoBack: Boolean(wv && readyRef.current),
          canGoForward: false,
          loading: false,
        };
      }
      if (!wv || !readyRef.current) {
        return {
          tabId: p.tabId,
          url: p.fallbackUrl,
          title: p.fallbackTitle,
          faviconUrl: faviconRef.current,
          canGoBack: false,
          canGoForward: false,
          loading: isLoading,
        };
      }
      try {
        const url = wv.getURL() || p.fallbackUrl;
        const title = wv.getTitle() || p.fallbackTitle || url;
        return {
          tabId: p.tabId,
          url,
          title,
          faviconUrl: faviconRef.current,
          canGoBack: wv.canGoBack(),
          canGoForward: wv.canGoForward(),
          loading: isLoading,
        };
      } catch {
        return {
          tabId: p.tabId,
          url: p.fallbackUrl,
          title: p.fallbackTitle,
          faviconUrl: faviconRef.current,
          canGoBack: false,
          canGoForward: false,
          loading: isLoading,
        };
      }
    }, []);

    const injectQuickGrab = useCallback(() => {
      const wv = webviewRef.current;
      if (!wv || !readyRef.current) return;
      void wv
        .executeJavaScript(buildAltClickQuickGrabScript(nonceRef.current), false)
        .catch(() => {});
    }, []);

    const applyZoomFactor = useCallback((zoom: number) => {
      const wv = webviewRef.current;
      if (!wv || !readyRef.current) return;
      try {
        wv.setZoomFactor(clampBrowserPageZoom(zoom));
      } catch {
        // Ignore if webContents is transitioning
      }
    }, []);

    const applyDeviceMode = useCallback(
      async (mode: BrowserDeviceMode, reloadPage: boolean) => {
        const wv = webviewRef.current;
        if (!wv || !readyRef.current || !bridge?.setWebviewDeviceMode) return;
        let wcId = webContentsIdRef.current;
        if (wcId === null) {
          try {
            wcId = wv.getWebContentsId();
            webContentsIdRef.current = wcId;
          } catch {
            wcId = null;
          }
        }
        if (wcId === null) return;
        const ok = await bridge.setWebviewDeviceMode(wcId, mode);
        lastAppliedDeviceModeRef.current = mode;
        if (ok && reloadPage) {
          try {
            wv.reload();
          } catch {
            // ignore
          }
        }
      },
      [bridge]
    );

    const navigateInTab = useCallback((urlOrQuery: string) => {
      const nextUrl = resolveNativeBrowserInput(
        urlOrQuery,
        latestPropsRef.current.defaultSearchTemplate
      );
      if (isNewTabUrl(nextUrl)) {
        isNewTabRef.current = true;
        loadingRef.current = false;
        setIsNewTab(true);
        latestPropsRef.current.onTabMetaChange({
          tabId: latestPropsRef.current.tabId,
          url: OPENBOARD_NEWTAB_URL,
          title: 'Tab Baru',
          faviconUrl: undefined,
          canGoBack: Boolean(webviewRef.current && readyRef.current),
          canGoForward: false,
          loading: false,
        });
        return;
      }

      isNewTabRef.current = false;
      loadingRef.current = true;
      setIsNewTab(false);
      latestPropsRef.current.onTabMetaChange({
        tabId: latestPropsRef.current.tabId,
        url: nextUrl,
        title: extractHostLabel(nextUrl, 'Memuat...'),
        faviconUrl: undefined,
        canGoBack: Boolean(webviewRef.current && readyRef.current && webviewRef.current.canGoBack()),
        canGoForward: false,
        loading: true,
      });

      const wv = webviewRef.current;
      if (wv) {
        void wv.loadURL(nextUrl).catch(() => {});
      } else {
        setMountedWebviewSrc(nextUrl);
      }
    }, []);

    // Register imperative handle for parent ElectronWebviewPane
    useEffect(() => {
      const handle: TabWebviewHandle = {
        navigate: navigateInTab,
        goBack: () => {
          const wv = webviewRef.current;
          if (isNewTabRef.current && wv && readyRef.current) {
            isNewTabRef.current = false;
            setIsNewTab(false);
            latestPropsRef.current.onTabMetaChange(readMeta(false));
            return;
          }
          if (wv && readyRef.current && wv.canGoBack()) wv.goBack();
        },
        goForward: () => {
          const wv = webviewRef.current;
          if (wv && readyRef.current && wv.canGoForward()) wv.goForward();
        },
        reload: () => {
          if (isNewTabRef.current) return;
          const wv = webviewRef.current;
          if (wv && readyRef.current) wv.reload();
        },
        getWebContentsId: () => {
          const wv = webviewRef.current;
          if (wv && typeof wv.getWebContentsId === 'function') {
            try {
              const id = wv.getWebContentsId();
              if (typeof id === 'number' && id > 0) {
                webContentsIdRef.current = id;
                return id;
              }
            } catch {
              // Webview not yet attached to guest webContents
            }
          }
          return webContentsIdRef.current;
        },
        getWebviewElement: () => webviewRef.current,
        getMeta: () => readMeta(loadingRef.current),
        isReady: () => readyRef.current,
        applyDeviceMode,
      };
      registerHandle(tab.id, handle);
      return () => registerHandle(tab.id, null);
    }, [applyDeviceMode, navigateInTab, readMeta, registerHandle, tab.id]);

    const hasWebview = Boolean(mountedWebviewSrc);

    // Attach native Electron <webview> lifecycle + console Alt+Click listener
    useEffect(() => {
      const wv = webviewRef.current;
      if (!wv) return;

      const emitMeta = (isLoading: boolean) => {
        loadingRef.current = isLoading;
        latestPropsRef.current.onTabMetaChange(readMeta(isLoading));
      };

      const onDomReady = () => {
        readyRef.current = true;
        try {
          const id = wv.getWebContentsId();
          webContentsIdRef.current = id;
          if (latestPropsRef.current.isActive) setLastActiveWebviewId(id);
        } catch {
          // ignore
        }
        applyZoomFactor(latestPropsRef.current.pageZoom);
        injectQuickGrab();
        emitMeta(false);
      };
      const onStartLoading = () => emitMeta(true);
      const onStopLoading = () => {
        applyZoomFactor(latestPropsRef.current.pageZoom);
        injectQuickGrab();
        emitMeta(false);
      };
      const onNavigate = () => {
        injectQuickGrab();
        emitMeta(false);
      };
      const onTitleUpdated = () => emitMeta(loadingRef.current);
      const onFaviconUpdated = (ev: Event) => {
        const favEv = ev as ElectronFaviconEvent;
        const first = Array.isArray(favEv.favicons) ? favEv.favicons[0] : undefined;
        if (first && /^https?:\/\//i.test(first)) {
          faviconRef.current = first;
          emitMeta(loadingRef.current);
        }
      };
      const onConsoleMessage = (ev: Event) => {
        if (!latestPropsRef.current.canEdit) return;
        const consoleEv = ev as ElectronConsoleMessageEvent;
        const msg = typeof consoleEv.message === 'string' ? consoleEv.message : '';
        if (!msg) return;
        const payload = parseAltGrabConsoleMessage(msg, nonceRef.current);
        if (!payload) return;
        latestPropsRef.current.onAltGrabImage(webContentsIdRef.current, payload);
      };

      wv.addEventListener('dom-ready', onDomReady);
      wv.addEventListener('did-start-loading', onStartLoading);
      wv.addEventListener('did-stop-loading', onStopLoading);
      wv.addEventListener('did-navigate', onNavigate);
      wv.addEventListener('did-navigate-in-page', onNavigate);
      wv.addEventListener('page-title-updated', onTitleUpdated);
      wv.addEventListener('page-favicon-updated', onFaviconUpdated);
      wv.addEventListener('console-message', onConsoleMessage);

      return () => {
        wv.removeEventListener('dom-ready', onDomReady);
        wv.removeEventListener('did-start-loading', onStartLoading);
        wv.removeEventListener('did-stop-loading', onStopLoading);
        wv.removeEventListener('did-navigate', onNavigate);
        wv.removeEventListener('did-navigate-in-page', onNavigate);
        wv.removeEventListener('page-title-updated', onTitleUpdated);
        wv.removeEventListener('page-favicon-updated', onFaviconUpdated);
        wv.removeEventListener('console-message', onConsoleMessage);
      };
    }, [applyZoomFactor, hasWebview, injectQuickGrab, readMeta]);

    // Sync independent page zoom whenever pageZoom prop changes
    useEffect(() => {
      applyZoomFactor(pageZoom);
    }, [applyZoomFactor, pageZoom]);

    // Sync Desktop/Mobile user-agent when user explicitly toggles deviceMode
    useEffect(() => {
      if (deviceMode === lastAppliedDeviceModeRef.current) return;
      if (!readyRef.current) {
        lastAppliedDeviceModeRef.current = deviceMode;
        return;
      }
      void applyDeviceMode(deviceMode, isActive);
    }, [applyDeviceMode, deviceMode, isActive]);

    return (
      <div
        data-testid={`electron-tab-panel-${tab.id}`}
        data-active={isActive ? 'true' : 'false'}
        className={`absolute inset-0 flex items-stretch justify-center overflow-hidden ${
          isActive
            ? 'visible pointer-events-auto z-10'
            : 'invisible pointer-events-none z-0'
        } ${
          deviceMode === 'mobile'
            ? 'bg-slate-900/95 px-2 py-2'
            : 'bg-white'
        }`}
      >
        <div
          className={
            deviceMode === 'mobile'
              ? 'relative flex h-full w-full max-w-[412px] flex-col overflow-hidden rounded-[22px] border-2 border-slate-700 bg-slate-950 shadow-2xl shadow-black/60'
              : 'relative h-full w-full bg-slate-950'
          }
        >
          {deviceMode === 'mobile' && (
            <div className="flex h-4 shrink-0 items-center justify-center bg-slate-900">
              <span className="h-1 w-14 rounded-full bg-slate-700" />
            </div>
          )}
          {mountedWebviewSrc &&
            React.createElement('webview', {
              ref: (node: ElectronWebviewElement | null) => {
                webviewRef.current = node;
              },
              src: mountedWebviewSrc,
              partition: 'persist:openboard-browser',
              useragent:
                initialDeviceModeRef.current === 'mobile'
                  ? MOBILE_WEBVIEW_USER_AGENT
                  : undefined,
              allowpopups: 'true',
              className: `min-h-0 w-full flex-1 border-0 bg-white ${
                isNewTab ? 'invisible pointer-events-none' : 'visible'
              }`,
              style: { width: '100%', height: '100%', display: 'inline-flex' },
            })}
          {isNewTab && (
            <div className="absolute inset-0 z-20">
              <BrowserNewTabPage
                onNavigate={navigateInTab}
                compact={deviceMode === 'mobile'}
              />
            </div>
          )}
        </div>
      </div>
    );
  }
);

export const ElectronWebviewPane = forwardRef<
  LiveChromiumPaneHandle,
  ElectronWebviewPaneProps
>(function ElectronWebviewPane(
  {
    tabs,
    activeTabId,
    deviceMode,
    pageZoom,
    adBlockEnabled,
    defaultSearchTemplate,
    canEdit,
    onMetaChange,
    onLiveImagesExtracted,
    onStampImage,
    onStampText,
    onOpenTab,
    onStampLinkCard,
    onToggleDeviceMode,
    onChangePageZoom,
    onToggleAdBlock,
    onSwitchToMirror,
  },
  ref
) {
  const pushToast = useToastStore((s) => s.pushToast);
  const bridge = getOpenBoardDesktopBridge();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const tabHandlesRef = useRef<Map<string, TabWebviewHandle>>(new Map());

  const [activeLoading, setActiveLoading] = useState(false);
  const [activeUrl, setActiveUrl] = useState(
    tabs.find((t) => t.id === activeTabId)?.url || tabs[0]?.url || 'https://www.google.com'
  );
  const [snipMode, setSnipMode] = useState(false);
  const [snipBox, setSnipBox] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<'extract' | 'capture' | null>(null);
  const [adBlockStats, setAdBlockStats] = useState<AdBlockerState>({
    enabled: adBlockEnabled,
    blockedCount: 0,
  });

  const callbacksRef = useRef({
    activeTabId,
    onMetaChange,
    onLiveImagesExtracted,
    onStampImage,
    onStampText,
    onOpenTab,
    pushToast,
  });
  callbacksRef.current = {
    activeTabId,
    onMetaChange,
    onLiveImagesExtracted,
    onStampImage,
    onStampText,
    onOpenTab,
    pushToast,
  };

  const registerHandle = useCallback(
    (tabId: string, handle: TabWebviewHandle | null) => {
      if (handle) {
        tabHandlesRef.current.set(tabId, handle);
      } else {
        tabHandlesRef.current.delete(tabId);
      }
    },
    []
  );

  const ownsWebContentsId = useCallback((wcId: number): boolean => {
    for (const handle of tabHandlesRef.current.values()) {
      if (handle.getWebContentsId() === wcId) return true;
    }
    return false;
  }, []);

  const getActiveHandle = useCallback((): TabWebviewHandle | null => {
    return tabHandlesRef.current.get(callbacksRef.current.activeTabId) ?? null;
  }, []);

  // Sync omnibox/navigation meta & track active webContentsId whenever user switches tabs
  useEffect(() => {
    const handle = tabHandlesRef.current.get(activeTabId);
    const activeTabObj = tabs.find((t) => t.id === activeTabId);
    if (handle) {
      const wcId = handle.getWebContentsId();
      if (wcId !== null) setLastActiveWebviewId(wcId);
      const meta = handle.getMeta();
      setActiveUrl(meta.url);
      setActiveLoading(meta.loading);
      callbacksRef.current.onMetaChange(meta);
    } else if (activeTabObj) {
      setActiveUrl(activeTabObj.url);
      setActiveLoading(false);
    }
  }, [activeTabId, tabs]);

  // Sync built-in Electron Ad-Blocker state & live blocked counter
  useEffect(() => {
    if (!bridge?.getAdBlockerState) return;
    let cancelled = false;
    void bridge.getAdBlockerState().then((state) => {
      if (!cancelled && state) {
        setAdBlockStats(state);
      }
    });
    const unsub = bridge.onAdBlockerStats?.((stats) => {
      setAdBlockStats(stats);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [bridge]);

  // Keep Electron session Ad-Blocker aligned with saved board preference
  useEffect(() => {
    if (!bridge?.setAdBlockerEnabled) return;
    void bridge.setAdBlockerEnabled(adBlockEnabled).then((state) => {
      if (state) setAdBlockStats(state);
    });
  }, [adBlockEnabled, bridge]);

  const handleTabMetaChange = useCallback((meta: ElectronTabMeta) => {
    if (meta.tabId === callbacksRef.current.activeTabId) {
      setActiveUrl(meta.url);
      setActiveLoading(meta.loading);
    }
    callbacksRef.current.onMetaChange(meta);
  }, []);

  const handleAltGrabImage = useCallback(
    async (
      wcId: number | null,
      payload: {
        url: string;
        alt: string;
        width: number;
        height: number;
        rect?: { x: number; y: number; width: number; height: number };
      }
    ) => {
      let fallbackDataUrl: string | undefined;
      if (wcId !== null && payload.rect && bridge?.captureWebviewRect) {
        try {
          const captured = await bridge.captureWebviewRect(wcId, payload.rect);
          if (captured?.dataUrl) {
            fallbackDataUrl = captured.dataUrl;
          }
        } catch {
          // Proceed with direct URL
        }
      }
      await callbacksRef.current.onStampImage({
        url: payload.url,
        fallbackDataUrl,
        alt: payload.alt,
        width: payload.width,
        height: payload.height,
      });
    },
    [bridge]
  );

  const handleExtractLiveImages = useCallback(async () => {
    const handle = getActiveHandle();
    const wv = handle?.getWebviewElement();
    if (!handle || !wv || !handle.isReady()) return;
    setBusyAction('extract');
    try {
      const images = await wv.executeJavaScript<
        Array<{ url: string; alt: string; width: number; height: number }>
      >(EXTRACT_LIVE_IMAGES_JS);
      callbacksRef.current.onLiveImagesExtracted({
        url: wv.getURL() || activeUrl,
        title: wv.getTitle() || 'Native Browser',
        images: Array.isArray(images) ? images : [],
      });
    } catch {
      callbacksRef.current.pushToast({
        title: 'Gagal mengekstrak gambar dari halaman ini',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  }, [activeUrl, getActiveHandle]);

  const handleCaptureRect = useCallback(
    async (rect?: { x: number; y: number; width: number; height: number }) => {
      const handle = getActiveHandle();
      const wv = handle?.getWebviewElement();
      if (!handle || !wv || !bridge || !canEdit) return;
      const wcId = handle.getWebContentsId();
      if (wcId === null) {
        callbacksRef.current.pushToast({
          title: 'Tunggu halaman browser selesai dimuat terlebih dahulu',
          variant: 'info',
        });
        return;
      }

      setBusyAction('capture');
      try {
        const result = await bridge.captureWebviewRect(wcId, rect);
        if (!result?.dataUrl) {
          callbacksRef.current.pushToast({
            title: 'Gagal mengambil tangkapan layar',
            variant: 'error',
          });
          return;
        }
        const pageTitle = wv.getTitle?.() || 'Native Browser';
        await callbacksRef.current.onStampImage({
          url: result.dataUrl,
          fallbackDataUrl: result.dataUrl,
          alt: rect
            ? `${pageTitle.slice(0, 34)} (Snip)`
            : `${pageTitle.slice(0, 34)} (Capture)`,
          width: result.width,
          height: result.height,
        });
      } finally {
        setBusyAction(null);
      }
    },
    [bridge, canEdit, getActiveHandle]
  );

  useImperativeHandle(
    ref,
    () => ({
      navigate: (urlOrQuery: string) => {
        const nextUrl = resolveNativeBrowserInput(urlOrQuery);
        setActiveUrl(nextUrl);
        getActiveHandle()?.navigate(nextUrl);
      },
      goBack: () => getActiveHandle()?.goBack(),
      goForward: () => getActiveHandle()?.goForward(),
      reload: () => getActiveHandle()?.reload(),
      extractLiveImages: () => {
        void handleExtractLiveImages();
      },
      captureViewport: () => {
        void handleCaptureRect();
      },
    }),
    [getActiveHandle, handleCaptureRect, handleExtractLiveImages]
  );

  // Listen for native right-click image, selected text → Sticky Note/Text Box, and open-in-new-tab IPC events
  useEffect(() => {
    if (!bridge) return;
    const unsubImage = bridge.onWebviewStampImage((payload) => {
      if (ownsWebContentsId(payload.webContentsId)) {
        void callbacksRef.current.onStampImage({
          url: payload.url,
          alt: payload.alt || 'Web Photo',
        });
      }
    });
    const unsubText = bridge.onWebviewStampText?.((payload) => {
      if (ownsWebContentsId(payload.webContentsId)) {
        callbacksRef.current.onStampText({
          text: payload.text,
          kind: payload.kind,
          sourceUrl: payload.sourceUrl,
          sourceTitle: payload.sourceTitle,
        });
      }
    });
    const unsubTab = bridge.onWebviewOpenTab?.((payload) => {
      if (ownsWebContentsId(payload.webContentsId)) {
        callbacksRef.current.onOpenTab(payload.url);
      }
    });
    return () => {
      unsubImage();
      unsubText?.();
      unsubTab?.();
    };
  }, [bridge, ownsWebContentsId]);

  // Escape cancels Snip mode
  useEffect(() => {
    if (!snipMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSnipMode(false);
        setSnipBox(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snipMode]);

  const getRelativeSnipPoint = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleSnipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativeSnipPoint(e.clientX, e.clientY);
    setSnipBox({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
  };

  const handleSnipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipBox) return;
    e.stopPropagation();
    const pt = getRelativeSnipPoint(e.clientX, e.clientY);
    setSnipBox((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
  };

  const handleSnipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipBox) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const pt = getRelativeSnipPoint(e.clientX, e.clientY);
    const left = Math.min(snipBox.startX, pt.x);
    const top = Math.min(snipBox.startY, pt.y);
    const width = Math.abs(pt.x - snipBox.startX);
    const height = Math.abs(pt.y - snipBox.startY);
    setSnipBox(null);
    setSnipMode(false);

    const stage = stageRef.current;
    const wv = getActiveHandle()?.getWebviewElement();
    if (!stage || !wv || width < 0.01 || height < 0.01) return;

    // Map selection accurately onto the active <webview> bounds (handles Mobile phone-frame centering too)
    const stageRect = stage.getBoundingClientRect();
    const wvRect = wv.getBoundingClientRect();
    if (wvRect.width <= 0 || wvRect.height <= 0) return;

    const selClientLeft = stageRect.left + left * stageRect.width;
    const selClientTop = stageRect.top + top * stageRect.height;
    const selClientRight = stageRect.left + (left + width) * stageRect.width;
    const selClientBottom = stageRect.top + (top + height) * stageRect.height;

    const relLeft = Math.max(0, Math.min(1, (selClientLeft - wvRect.left) / wvRect.width));
    const relTop = Math.max(0, Math.min(1, (selClientTop - wvRect.top) / wvRect.height));
    const relRight = Math.max(0, Math.min(1, (selClientRight - wvRect.left) / wvRect.width));
    const relBottom = Math.max(0, Math.min(1, (selClientBottom - wvRect.top) / wvRect.height));

    const vw = wv.clientWidth || 760;
    const vh = wv.clientHeight || 460;
    const captureRect = {
      x: Math.round(relLeft * vw),
      y: Math.round(relTop * vh),
      width: Math.round((relRight - relLeft) * vw),
      height: Math.round((relBottom - relTop) * vh),
    };
    if (captureRect.width >= 16 && captureRect.height >= 16) {
      void handleCaptureRect(captureRect);
    }
  };

  const normalizedSnip = snipBox
    ? {
        left: Math.min(snipBox.startX, snipBox.endX),
        top: Math.min(snipBox.startY, snipBox.endY),
        width: Math.abs(snipBox.endX - snipBox.startX),
        height: Math.abs(snipBox.endY - snipBox.startY),
      }
    : null;

  const zoomPercent = Math.round(clampBrowserPageZoom(pageZoom) * 100);
  const isGoogleAuthPage = /(^https?:\/\/)?accounts\.google\./i.test(activeUrl);

  return (
    <div
      data-testid="electron-webview-pane"
      onPointerDown={() => {
        const wcId = getActiveHandle()?.getWebContentsId();
        if (wcId !== null && wcId !== undefined) setLastActiveWebviewId(wcId);
      }}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950"
    >
      {/* Compact Native 60 FPS Power Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            data-testid="electron-webview-badge"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            <Zap className="h-2.5 w-2.5" />
            60 FPS
          </span>

          {/* Mobile / Desktop Mode Toggle */}
          <button
            type="button"
            data-testid="electron-webview-device-btn"
            onClick={onToggleDeviceMode}
            title={
              deviceMode === 'mobile'
                ? 'Mode Mobile aktif — klik untuk kembali ke Desktop'
                : 'Mode Desktop — klik untuk tampilan HP (cocok untuk IG/TikTok/Pinterest)'
            }
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
              deviceMode === 'mobile'
                ? 'border-indigo-500/50 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {deviceMode === 'mobile' ? (
              <>
                <Smartphone className="h-3 w-3" />
                Mobile
              </>
            ) : (
              <>
                <Monitor className="h-3 w-3" />
                Desktop
              </>
            )}
          </button>

          {/* Independent Webpage Zoom Controls (50% - 200%) */}
          <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              data-testid="electron-webview-zoom-out"
              onClick={() => onChangePageZoom(stepBrowserPageZoom(pageZoom, 'out'))}
              title="Perkecil halaman web"
              aria-label="Zoom out webpage"
              className="rounded-l-lg px-1 py-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <button
              type="button"
              data-testid="electron-webview-zoom-reset"
              onClick={() => onChangePageZoom(1)}
              title="Reset zoom halaman ke 100%"
              className="font-mono-num px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:text-emerald-600 dark:text-slate-200"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              data-testid="electron-webview-zoom-in"
              onClick={() => onChangePageZoom(stepBrowserPageZoom(pageZoom, 'in'))}
              title="Perbesar halaman web"
              aria-label="Zoom in webpage"
              className="rounded-r-lg px-1 py-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>

          {/* Built-in Lightweight Ad-Blocker Toggle */}
          <button
            type="button"
            data-testid="electron-webview-adblock-btn"
            onClick={() => onToggleAdBlock(!adBlockEnabled)}
            title={
              adBlockEnabled
                ? `Ad-Blocker AKTIF (${adBlockStats.blockedCount} iklan/tracker diblokir) — klik untuk matikan`
                : 'Ad-Blocker MATI — klik untuk aktifkan blokir iklan ringan'
            }
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
              adBlockEnabled
                ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800'
            }`}
          >
            {adBlockEnabled ? (
              <Shield className="h-3 w-3" />
            ) : (
              <ShieldOff className="h-3 w-3" />
            )}
            <span className="font-mono-num">
              {adBlockEnabled ? adBlockStats.blockedCount : 'OFF'}
            </span>
          </button>

          <span className="hidden truncate text-[10px] text-slate-400 xl:inline">
            {activeLoading
              ? 'Memuat...'
              : 'Alt+Klik foto → Kanvas · Blok teks + Klik Kanan → Note'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {canEdit && (
            <>
              <button
                type="button"
                data-testid="electron-webview-snip-btn"
                onClick={() => {
                  setSnipMode((v) => !v);
                  setSnipBox(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                  snipMode
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/20 dark:text-emerald-300'
                }`}
              >
                <Crop className="h-3 w-3" />
                {snipMode ? 'Snip: ON' : 'Snip'}
              </button>

              <button
                type="button"
                data-testid="electron-webview-capture-btn"
                disabled={busyAction === 'capture'}
                onClick={() => void handleCaptureRect()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {busyAction === 'capture' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Camera className="h-3 w-3" />
                )}
                Capture
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="electron-webview-extract-btn"
            disabled={busyAction === 'extract'}
            onClick={() => void handleExtractLiveImages()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {busyAction === 'extract' ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Images className="h-3 w-3" />
            )}
            Ekstrak
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={onStampLinkCard}
              title="Tempel kartu link halaman ini ke kanvas"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Link2 className="h-3 w-3" />
              Link
            </button>
          )}
        </div>
      </div>

      {/* Helpful banner if user opens accounts.google.com inside embedded webview */}
      {isGoogleAuthPage && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/90 px-3 py-1.5 text-[11px] text-amber-100">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            Jika Google membatasi login di embedded webview, kamu bisa buka di Chrome asli atau gunakan Mirror Chrome.
          </span>
          <div className="flex items-center gap-1.5">
            {bridge && (
              <button
                type="button"
                onClick={() => void bridge.openExternal(activeUrl)}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-500"
              >
                <ExternalLink className="h-3 w-3" />
                Chrome Asli
              </button>
            )}
            {onSwitchToMirror && (
              <button
                type="button"
                onClick={onSwitchToMirror}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-violet-500"
              >
                <Cast className="h-3 w-3" />
                Mirror Chrome
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-Tab Native 60 FPS Chromium Webview Stage */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden bg-white">
        {tabs.map((tab) => (
          <ElectronTabWebview
            key={tab.id}
            tab={tab}
            isActive={tab.id === activeTabId}
            deviceMode={deviceMode}
            pageZoom={pageZoom}
            defaultSearchTemplate={defaultSearchTemplate}
            canEdit={canEdit}
            registerHandle={registerHandle}
            onTabMetaChange={handleTabMetaChange}
            onAltGrabImage={handleAltGrabImage}
          />
        ))}

        {/* Snip Area Overlay above <webview> when snipMode is active */}
        {snipMode && (
          <div
            data-testid="electron-webview-snip-overlay"
            onPointerDown={handleSnipPointerDown}
            onPointerMove={handleSnipPointerMove}
            onPointerUp={handleSnipPointerUp}
            className="absolute inset-0 z-30 cursor-crosshair bg-slate-950/15 select-none"
          >
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/90 px-3 py-1 text-[10px] font-semibold text-white shadow-lg ring-1 ring-white/15">
              Tarik kotak di area halaman mana pun untuk Snip → langsung masuk Kanvas (Esc batal)
            </div>
            {normalizedSnip && normalizedSnip.width > 0.005 && normalizedSnip.height > 0.005 && (
              <div
                style={{
                  left: `${normalizedSnip.left * 100}%`,
                  top: `${normalizedSnip.top * 100}%`,
                  width: `${normalizedSnip.width * 100}%`,
                  height: `${normalizedSnip.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-emerald-400 bg-emerald-400/15 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
});
