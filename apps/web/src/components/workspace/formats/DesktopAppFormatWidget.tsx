import {
  screenToWorld,
  type BrowserDockSide,
  type DesktopAppDisplayMode,
  type DesktopAppObject,
  type ViewportState,
} from '@openboard/shared';
import {
  AppWindow,
  Camera,
  Crop,
  ExternalLink,
  FolderOpen,
  Layers,
  Loader2,
  Monitor,
  MonitorPlay,
  MousePointerClick,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useToastStore } from '../../../store/toastStore';
import {
  getOpenBoardDesktopBridge,
  isElectronDesktop,
  type DesktopWindowEntry,
} from '../../../utils/desktopBridge';
import { createImageObjectFromUrl } from '../../../utils/imageUpload';
import { mapOverlaySelectionToVideoCrop } from './ChromeMirrorPane';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface DesktopAppFormatWidgetProps {
  object: DesktopAppObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const QUICK_WINDOWS_APPS = [
  { label: 'Notepad', cmd: 'notepad.exe', badge: 'Teks' },
  { label: 'Paint', cmd: 'mspaint.exe', badge: 'Gambar' },
  { label: 'Calculator', cmd: 'calc.exe', badge: 'Alat' },
  { label: 'Explorer', cmd: 'explorer.exe', badge: 'File' },
  { label: 'VS Code', cmd: 'code', badge: 'Kode' },
  { label: 'PowerShell', cmd: 'powershell.exe', badge: 'CLI' },
] as const;

type NativeSyncVisualStatus =
  | 'idle'
  | 'synced'
  | 'paused-zoom'
  | 'paused-modal'
  | 'paused-blur'
  | 'access-denied';

export const DesktopAppFormatWidget: React.FC<DesktopAppFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const liveDragPos = useBoardDocumentStore(
    (s) => s.liveDragPositions[object.id]
  );
  const boardId = useCanvasStore((s) => s.boardId);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const pushToast = useToastStore((s) => s.pushToast);

  const bridge = getOpenBoardDesktopBridge();
  const desktopMode = isElectronDesktop();
  const isWindowsDesktop = desktopMode && bridge?.platform === 'win32';
  const dockSide = object.dockSide ?? null;
  const dockWidth = object.dockWidth ?? 520;
  const displayMode: DesktopAppDisplayMode = object.displayMode ?? 'live';

  const [boundWindow, setBoundWindow] = useState<DesktopWindowEntry | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [windowsList, setWindowsList] = useState<DesktopWindowEntry[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [launchingTarget, setLaunchingTarget] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');

  const [streamActive, setStreamActive] = useState(false);
  const [fallbackFrame, setFallbackFrame] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [usingFallbackFeed, setUsingFallbackFeed] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [nativeStatus, setNativeStatus] = useState<NativeSyncVisualStatus>('idle');

  const [snipMode, setSnipMode] = useState(false);
  const [snipBox, setSnipBox] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [capturing, setCapturing] = useState(false);

  const slotRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isCurrentlySyncedRef = useRef(false);
  const pausedByExternalBlurRef = useRef(false);
  const lastSyncedKeyRef = useRef<string>('');
  const syncRafRef = useRef<number | null>(null);
  const syncSeqRef = useRef(0);
  const boundHwndRef = useRef<number | null>(null);
  const stampCountRef = useRef(0);

  boundHwndRef.current = boundWindow?.hwnd ?? null;

  const stopLiveStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamActive(false);
    setUsingFallbackFeed(false);
  }, []);

  const releaseBoundWindow = useCallback(
    async (hwndOverride?: number, pushBehindHost = true) => {
      syncSeqRef.current += 1;
      const hwnd = hwndOverride ?? boundHwndRef.current;
      isCurrentlySyncedRef.current = false;
      lastSyncedKeyRef.current = '';
      if (hwnd && bridge?.releaseNativeWindow) {
        await bridge.releaseNativeWindow(hwnd, pushBehindHost).catch(() => {});
      }
    },
    [bridge]
  );

  const refreshWindowsList = useCallback(async () => {
    if (!bridge?.listDesktopWindows) return;
    setLoadingList(true);
    try {
      const res = await bridge.listDesktopWindows();
      if (res.ok) {
        setWindowsList(res.windows);
      }
    } finally {
      setLoadingList(false);
    }
  }, [bridge]);

  // Fetch open Windows list whenever picker is visible
  useEffect(() => {
    if (isWindowsDesktop && pickerOpen) {
      void refreshWindowsList();
    }
  }, [isWindowsDesktop, pickerOpen, refreshWindowsList]);

  // Start targeted 60 FPS Live Mirror stream for the bound window
  const startLiveStreamForWindow = useCallback(
    async (targetWin: DesktopWindowEntry | null) => {
      stopLiveStream();
      setStreamError(null);
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getDisplayMedia
      ) {
        setStreamError('Browser ini belum mendukung live window capture.');
        return;
      }
      try {
        let mediaStream: MediaStream | null = null;

        // 1. Electron Desktop: direct hardware desktopCapturer stream by exact sourceId (no user-gesture timeout & supports multiple cards simultaneously!)
        if (desktopMode && targetWin?.sourceId && navigator.mediaDevices?.getUserMedia) {
          try {
            const electronConstraints = {
              audio: false,
              video: {
                mandatory: {
                  chromeMediaSource: 'desktop',
                  chromeMediaSourceId: targetWin.sourceId,
                  maxFrameRate: 60,
                },
              },
            } as unknown as MediaStreamConstraints;
            mediaStream = await navigator.mediaDevices.getUserMedia(
              electronConstraints
            );
          } catch {
            mediaStream = null;
          }
        }

        // 2. Fallback: standard getDisplayMedia (for Web browsers or if sourceId changed)
        if (!mediaStream && navigator.mediaDevices?.getDisplayMedia) {
          if (targetWin && bridge?.selectCaptureWindowSource) {
            await bridge.selectCaptureWindowSource({
              sourceId: targetWin.sourceId,
              hwnd: targetWin.hwnd,
            });
          }
          mediaStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
        }

        if (!mediaStream) {
          throw new Error('No capture stream available');
        }

        streamRef.current = mediaStream;
        const track = mediaStream.getVideoTracks()[0];
        if (track) {
          track.onended = () => {
            setStreamActive(false);
          };
        }
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          await videoRef.current.play().catch(() => {});
        }
        setUsingFallbackFeed(false);
        setStreamActive(true);
      } catch (err) {
        // 3. Automatic seamless fallback in Electron Desktop: DWM/GDI live frame capture
        // Works even on dual-GPU laptops, RDP, or headless sessions where WGC WebRTC stream is blocked!
        if (desktopMode && targetWin && bridge?.captureDesktopWindowFrame) {
          const snap = await bridge.captureDesktopWindowFrame({
            sourceId: targetWin.sourceId,
            hwnd: targetWin.hwnd,
            width: 960,
            height: 640,
          });
          if (snap?.dataUrl) {
            setFallbackFrame(snap);
            setUsingFallbackFeed(true);
            setStreamError(null);
            return;
          }
        }
        const msg = err instanceof Error ? err.message : '';
        setStreamError(
          msg
            ? `Tidak bisa memulai Live Mirror 60 FPS (${msg}).`
            : 'Tidak bisa memulai Live Mirror 60 FPS (pastikan jendela tidak diminimize).'
        );
      }
    },
    [bridge, desktopMode, stopLiveStream]
  );

  // Continuous live frame polling when using DWM/GDI fallback feed in Live mode
  useEffect(() => {
    if (
      !usingFallbackFeed ||
      !boundWindow ||
      pickerOpen ||
      !bridge?.captureDesktopWindowFrame
    ) {
      return;
    }
    let cancelled = false;
    let inFlight = false;
    const pollMs = displayMode === 'live' ? 180 : 1200;
    const id = window.setInterval(() => {
      if (cancelled || inFlight) return;
      inFlight = true;
      void bridge
        .captureDesktopWindowFrame!({
          sourceId: boundWindow.sourceId,
          hwnd: boundWindow.hwnd,
          width: 960,
          height: 640,
        })
        .then((snap) => {
          if (!cancelled && snap?.dataUrl) {
            setFallbackFrame(snap);
          }
        })
        .finally(() => {
          inFlight = false;
        });
    }, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [boundWindow, bridge, displayMode, pickerOpen, usingFallbackFeed]);

  // Re-attach MediaStream when video node mounts
  useEffect(() => {
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [streamActive, pickerOpen, displayMode]);

  const ensureExclusiveNativeMode = useCallback(() => {
    const allObjects = useBoardDocumentStore.getState().objects;
    for (const other of Object.values(allObjects)) {
      if (
        other.id !== object.id &&
        other.type === 'desktop_app' &&
        other.displayMode === 'native'
      ) {
        updateObject(other.id, { displayMode: 'live' }, { recordHistory: false });
      }
    }
  }, [object.id, updateObject]);

  const attachWindow = useCallback(
    async (
      winEntry: DesktopWindowEntry,
      preferredMode?: DesktopAppDisplayMode,
      executablePath?: string
    ) => {
      // Release any previously bound window before switching
      if (boundHwndRef.current && boundHwndRef.current !== winEntry.hwnd) {
        await releaseBoundWindow(boundHwndRef.current);
      }

      const nextMode = preferredMode ?? displayMode;
      if (nextMode === 'native') {
        ensureExclusiveNativeMode();
      }

      pausedByExternalBlurRef.current = false;
      setBoundWindow(winEntry);
      setPickerOpen(false);
      setSnipMode(false);
      setSnipBox(null);

      const cleanTitle =
        winEntry.title.trim().slice(0, 42) ||
        winEntry.processName ||
        'Windows Desktop App';

      updateObject(
        object.id,
        {
          title: cleanTitle,
          processName: winEntry.processName || object.processName,
          windowTitle: winEntry.title,
          ...(executablePath ? { executablePath } : {}),
          displayMode: nextMode,
        },
        { recordHistory: false }
      );

      // Start Live 60 FPS stream right away when entering Live mode
      // (in Native Sync mode, WGC capture stays paused while synced so Windows doesn't draw a yellow border!)
      if (nextMode === 'live') {
        void startLiveStreamForWindow(winEntry);
      } else {
        stopLiveStream();
      }
    },
    [
      displayMode,
      ensureExclusiveNativeMode,
      object.id,
      object.processName,
      releaseBoundWindow,
      startLiveStreamForWindow,
      stopLiveStream,
      updateObject,
    ]
  );

  const handleLaunchApp = useCallback(
    async (targetPath: string, label?: string) => {
      if (!bridge?.launchDesktopApp) return;
      setLaunchingTarget(label || targetPath);
      try {
        const res = await bridge.launchDesktopApp(targetPath);
        if (!res.ok || !res.window) {
          pushToast({
            title: `Gagal membuka ${label || 'aplikasi'}`,
            description:
              res.error || 'Coba klik Refresh jika jendela aplikasi baru saja terbuka.',
            variant: 'error',
          });
          await refreshWindowsList();
          return;
        }
        await attachWindow(res.window, displayMode, targetPath);
        pushToast({
          title: `${res.window.processName || label || 'Aplikasi'} terhubung ke kanvas`,
          description:
            displayMode === 'native'
              ? 'Mode Native Sync aktif — langsung klik & pakai di dalam bingkai kartu.'
              : 'Mode Live 60 FPS aktif — klik "Native Sync" kapan saja untuk langsung berinteraksi.',
          variant: 'success',
        });
      } finally {
        setLaunchingTarget(null);
      }
    },
    [attachWindow, bridge, displayMode, pushToast, refreshWindowsList]
  );

  const handleBrowseExe = useCallback(async () => {
    if (!bridge?.pickDesktopAppFile) return;
    const picked = await bridge.pickDesktopAppFile();
    if (!picked) return;
    const baseName = picked.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || picked;
    await handleLaunchApp(picked, baseName);
  }, [bridge, handleLaunchApp]);

  const handleSwitchDisplayMode = useCallback(
    async (nextMode: DesktopAppDisplayMode) => {
      if (nextMode === 'native') {
        if (!isWindowsDesktop) {
          pushToast({
            title: 'Mode Native Sync khusus OpenBoard Desktop Windows',
            description: 'Buka aplikasi melalui OpenBoard-Desktop.bat untuk menempel jendela Windows asli.',
            variant: 'info',
          });
          return;
        }
        ensureExclusiveNativeMode();
        pausedByExternalBlurRef.current = false;
      } else {
        await releaseBoundWindow();
        setNativeStatus('idle');
      }
      updateObject(object.id, { displayMode: nextMode }, { recordHistory: false });
    },
    [
      ensureExclusiveNativeMode,
      isWindowsDesktop,
      object.id,
      pushToast,
      releaseBoundWindow,
      updateObject,
    ]
  );

  // Core Native Synced Window geometry synchronizer (rAF-throttled + DPI & DWM compensated in main process)
  const runNativeSync = useCallback(
    async (forceFocus = false) => {
      if (!isWindowsDesktop || !bridge?.syncNativeWindow) return;
      const winEntry = boundWindow;
      if (!winEntry || displayMode !== 'native' || pickerOpen || snipMode) {
        if (isCurrentlySyncedRef.current) {
          await releaseBoundWindow(winEntry?.hwnd, true);
        }
        setNativeStatus('idle');
        return;
      }

      if (pausedByExternalBlurRef.current && !forceFocus) {
        if (isCurrentlySyncedRef.current) {
          await releaseBoundWindow(winEntry.hwnd, false);
        }
        setNativeStatus('paused-blur');
        return;
      }

      // Auto-pause if any OpenBoard modal dialog is open so the native app never covers modals!
      const hasOpenModal = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"]')
      );
      if (hasOpenModal) {
        if (isCurrentlySyncedRef.current) {
          await releaseBoundWindow(winEntry.hwnd, true);
        }
        setNativeStatus('paused-modal');
        return;
      }

      const slotEl = slotRef.current;
      if (!slotEl) return;
      const raw = slotEl.getBoundingClientRect();

      // Auto-pause to Live 60 FPS only when the visible slot is genuinely too small or zoomed very far out
      if ((!dockSide && viewport.scale < 0.45) || raw.width < 280 || raw.height < 180) {
        if (isCurrentlySyncedRef.current) {
          await releaseBoundWindow(winEntry.hwnd, true);
        }
        setNativeStatus('paused-zoom');
        return;
      }

      // Clip strictly inside OpenBoard's safe canvas area (below TopNavigation header)
      const safeLeft = Math.max(8, raw.left);
      const safeTop = Math.max(58, raw.top);
      const safeRight = Math.min(window.innerWidth - 8, raw.right);
      const safeBottom = Math.min(window.innerHeight - 8, raw.bottom);
      const clippedWidth = Math.round(safeRight - safeLeft);
      const clippedHeight = Math.round(safeBottom - safeTop);

      if (clippedWidth < 260 || clippedHeight < 160) {
        if (isCurrentlySyncedRef.current) {
          await releaseBoundWindow(winEntry.hwnd, true);
        }
        setNativeStatus('paused-zoom');
        return;
      }

      const dipRect = {
        x: Math.round(safeLeft),
        y: Math.round(safeTop),
        width: clippedWidth,
        height: clippedHeight,
      };
      const key = `${winEntry.hwnd}:${Math.round(dipRect.x / 2)}:${Math.round(
        dipRect.y / 2
      )}:${Math.round(dipRect.width / 2)}:${Math.round(dipRect.height / 2)}`;

      if (!forceFocus && isCurrentlySyncedRef.current && lastSyncedKeyRef.current === key) {
        return;
      }
      lastSyncedKeyRef.current = key;
      const seq = ++syncSeqRef.current;

      const res = await bridge.syncNativeWindow({
        hwnd: winEntry.hwnd,
        dipRect,
        topmost: true,
        focus: forceFocus,
      });

      // Ignore stale responses if a newer release/sync already occurred while IPC was in flight
      if (seq !== syncSeqRef.current) return;

      if (res.ok) {
        isCurrentlySyncedRef.current = true;
        pausedByExternalBlurRef.current = false;
        setNativeStatus('synced');
      } else if (res.accessDenied) {
        isCurrentlySyncedRef.current = false;
        setNativeStatus('access-denied');
        updateObject(object.id, { displayMode: 'live' }, { recordHistory: false });
        pushToast({
          title: 'Aplikasi berjalan sebagai Administrator (UIPI)',
          description:
            'Windows membatasi pemindahan jendela Administrator. Dialihkan otomatis ke Mode Live 60 FPS.',
          variant: 'info',
        });
      } else if (res.notFound) {
        isCurrentlySyncedRef.current = false;
        setBoundWindow(null);
        setPickerOpen(true);
        stopLiveStream();
        pushToast({
          title: 'Jendela aplikasi telah ditutup',
          variant: 'info',
        });
      }
    },
    [
      boundWindow,
      bridge,
      displayMode,
      dockSide,
      isWindowsDesktop,
      object.id,
      pickerOpen,
      pushToast,
      releaseBoundWindow,
      snipMode,
      stopLiveStream,
      updateObject,
      viewport.scale,
    ]
  );

  // Manage Live 60 FPS WGC capture cleanly:
  // - Pause WGC capture while Native Sync is actively docked (eliminates Windows' yellow capture border & saves GPU!)
  // - Automatically start/resume Live Mirror whenever in Live mode or whenever Native Sync auto-pauses
  const liveFeedNeeded =
    Boolean(boundWindow) &&
    !pickerOpen &&
    (displayMode === 'live' || nativeStatus !== 'synced');

  useEffect(() => {
    if (!boundWindow || pickerOpen) return;
    if (liveFeedNeeded) {
      if (!streamRef.current && !usingFallbackFeed) {
        void startLiveStreamForWindow(boundWindow);
      }
    } else if (streamRef.current || usingFallbackFeed) {
      stopLiveStream();
    }
  }, [
    boundWindow,
    liveFeedNeeded,
    pickerOpen,
    startLiveStreamForWindow,
    stopLiveStream,
    usingFallbackFeed,
  ]);

  const scheduleNativeSync = useCallback(
    (forceFocus = false) => {
      if (syncRafRef.current !== null) {
        cancelAnimationFrame(syncRafRef.current);
      }
      syncRafRef.current = requestAnimationFrame(() => {
        syncRafRef.current = null;
        void runNativeSync(forceFocus);
      });
    },
    [runNativeSync]
  );

  // Trigger coordinate sync whenever card position/size, live header drag, viewport pan/zoom, dock, or mode changes
  useEffect(() => {
    scheduleNativeSync(false);
  }, [
    scheduleNativeSync,
    boundWindow,
    displayMode,
    pickerOpen,
    snipMode,
    object.x,
    object.y,
    object.width,
    object.height,
    liveDragPos?.x,
    liveDragPos?.y,
    dockSide,
    dockWidth,
    viewport.x,
    viewport.y,
    viewport.scale,
    stageSize.width,
    stageSize.height,
  ]);

  // React to Electron host window move, resize, minimize, blur-external, and focus events
  useEffect(() => {
    if (!isWindowsDesktop || !bridge?.onHostWindowEvent) return;
    return bridge.onHostWindowEvent((ev) => {
      if (ev.type === 'bounds-changed') {
        scheduleNativeSync(false);
      } else if (ev.type === 'minimize' || ev.type === 'blur-external') {
        pausedByExternalBlurRef.current = true;
        isCurrentlySyncedRef.current = false;
        lastSyncedKeyRef.current = '';
        if (displayMode === 'native' && boundHwndRef.current) {
          setNativeStatus('paused-blur');
        }
      } else if (ev.type === 'focus') {
        pausedByExternalBlurRef.current = false;
        lastSyncedKeyRef.current = '';
        scheduleNativeSync(false);
      }
    });
  }, [bridge, displayMode, isWindowsDesktop, scheduleNativeSync]);

  // Periodic health & modal check while bound (keeps title fresh & auto-pauses if modal opens)
  useEffect(() => {
    if (!isWindowsDesktop || !boundWindow || !bridge?.checkNativeWindow) return;
    const timer = window.setInterval(() => {
      void (async () => {
        const info = await bridge.checkNativeWindow!(boundWindow.hwnd);
        if (!info.alive) {
          isCurrentlySyncedRef.current = false;
          setBoundWindow(null);
          setPickerOpen(true);
          stopLiveStream();
          pushToast({
            title: `Aplikasi "${boundWindow.processName || boundWindow.title}" ditutup`,
            variant: 'info',
          });
          return;
        }
        if (info.title && info.title !== boundWindow.title) {
          setBoundWindow((prev) => (prev ? { ...prev, title: info.title } : prev));
        }
        if (displayMode === 'native') {
          scheduleNativeSync(false);
        }
      })();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [
    boundWindow,
    bridge,
    displayMode,
    isWindowsDesktop,
    pushToast,
    scheduleNativeSync,
    stopLiveStream,
  ]);

  // Guaranteed cleanup when card unmounts or is deleted
  useEffect(() => {
    return () => {
      if (syncRafRef.current !== null) {
        cancelAnimationFrame(syncRafRef.current);
      }
      stopLiveStream();
      if (boundHwndRef.current && bridge?.releaseNativeWindow) {
        void bridge.releaseNativeWindow(boundHwndRef.current);
      }
    };
  }, [bridge, stopLiveStream]);

  // Pin / Dock toggle (left or right edge at crisp 100% scale!)
  const handleToggleDock = useCallback(
    (targetSide: BrowserDockSide | null) => {
      if (!canEdit) return;
      const nextSide: BrowserDockSide | null =
        dockSide === targetSide ? null : targetSide;

      if (nextSide) {
        const allObjects = useBoardDocumentStore.getState().objects;
        for (const other of Object.values(allObjects)) {
          if (
            other.id !== object.id &&
            (other.type === 'browser' || other.type === 'desktop_app') &&
            other.dockSide === nextSide
          ) {
            updateObject(other.id, { dockSide: null }, { recordHistory: false });
          }
        }
        updateObject(
          object.id,
          { dockSide: nextSide, dockWidth: object.dockWidth ?? 520 },
          { recordHistory: false }
        );
        pushToast({
          title: `Desktop App di-Pin ke sisi ${nextSide === 'left' ? 'Kiri' : 'Kanan'}`,
          description: 'Bebas pan & zoom kanvas sementara aplikasi tetap stabil di pinggir layar.',
          variant: 'success',
        });
      } else {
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
      }
    },
    [
      canEdit,
      dockSide,
      object.dockWidth,
      object.height,
      object.id,
      object.width,
      pushToast,
      updateObject,
    ]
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

  // Stamp full frame or Snip crop from Live 60 FPS video (or DWM fallback live frame) directly to Infinite Canvas
  const stampVideoFrameToCanvas = useCallback(
    async (selection?: { left: number; top: number; width: number; height: number }) => {
      const video = videoRef.current;
      const slot = slotRef.current;
      const hasLiveVideo = Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
      const hasFallbackImg = Boolean(usingFallbackFeed && fallbackFrame?.dataUrl);

      if (!hasLiveVideo && !hasFallbackImg) {
        pushToast({
          title: 'Live stream belum siap untuk di-capture',
          variant: 'error',
        });
        return;
      }

      setCapturing(true);
      try {
        let sourceWidth = 0;
        let sourceHeight = 0;
        let drawSource: CanvasImageSource | null = null;

        if (hasLiveVideo && video) {
          sourceWidth = video.videoWidth;
          sourceHeight = video.videoHeight;
          drawSource = video;
        } else if (fallbackFrame) {
          const loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new window.Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Gagal memuat frame capture'));
            img.src = fallbackFrame.dataUrl;
          });
          sourceWidth = loadedImg.naturalWidth || fallbackFrame.width;
          sourceHeight = loadedImg.naturalHeight || fallbackFrame.height;
          drawSource = loadedImg;
        }

        if (!drawSource || sourceWidth <= 0 || sourceHeight <= 0) return;

        let sx = 0;
        let sy = 0;
        let sw = sourceWidth;
        let sh = sourceHeight;

        if (selection && slot) {
          const rect = slot.getBoundingClientRect();
          const mapped = mapOverlaySelectionToVideoCrop({
            boxWidth: rect.width,
            boxHeight: rect.height,
            videoWidth: sourceWidth,
            videoHeight: sourceHeight,
            selection,
          });
          if (!mapped) return;
          sx = mapped.sx;
          sy = mapped.sy;
          sw = mapped.sw;
          sh = mapped.sh;
        }

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(drawSource, sx, sy, sw, sh, 0, 0, sw, sh);
        const dataUrl = canvas.toDataURL('image/png');

        const slotIdx = stampCountRef.current++ % 6;
        const vp = useCanvasStore.getState().viewport;
        const sz = useCanvasStore.getState().stageSize;
        const worldCenter = dockSide
          ? screenToWorld(
              {
                x:
                  (dockSide === 'left' ? 76 + dockWidth : 76) +
                  Math.max(160, sz.width - dockWidth - 120) / 2 +
                  (slotIdx % 2) * 140,
                y: sz.height / 2 + Math.floor(slotIdx / 2) * 120,
              },
              vp
            )
          : {
              x: Math.round(object.x + object.width + 180 + (slotIdx % 2) * 180),
              y: Math.round(object.y + 140 + Math.floor(slotIdx / 2) * 160),
            };

        const imgObj = await createImageObjectFromUrl({
          url: dataUrl,
          alt: `${boundWindow?.processName || object.title} Capture`,
          fallbackWidth: sw,
          fallbackHeight: sh,
          worldCenter,
          boardId: boardId ?? undefined,
        });
        addObject(imgObj);
        pushToast({
          title: selection
            ? 'Hasil Snip aplikasi ditempel ke kanvas!'
            : 'Capture layar aplikasi ditempel ke kanvas!',
          variant: 'success',
        });
      } finally {
        setCapturing(false);
      }
    },
    [
      addObject,
      boardId,
      boundWindow?.processName,
      dockSide,
      dockWidth,
      fallbackFrame,
      object.title,
      object.width,
      object.x,
      object.y,
      pushToast,
      usingFallbackFeed,
    ]
  );

  // Snip drag handlers on Live 60 FPS overlay
  const normalizedSnip = useMemo(() => {
    if (!snipBox) return null;
    const left = Math.min(snipBox.startX, snipBox.endX);
    const top = Math.min(snipBox.startY, snipBox.endY);
    const width = Math.abs(snipBox.endX - snipBox.startX);
    const height = Math.abs(snipBox.endY - snipBox.startY);
    return { left, top, width, height };
  }, [snipBox]);

  const handleSnipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    e.currentTarget.setPointerCapture(e.pointerId);
    setSnipBox({ startX: nx, startY: ny, endX: nx, endY: ny });
  };

  const handleSnipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipBox) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setSnipBox((prev) => (prev ? { ...prev, endX: nx, endY: ny } : null));
  };

  const handleSnipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipBox) return;
    e.stopPropagation();
    const sel = normalizedSnip;
    setSnipBox(null);
    setSnipMode(false);
    if (sel && sel.width >= 0.02 && sel.height >= 0.02) {
      void stampVideoFrameToCanvas(sel);
    }
  };

  // Filtered window list for picker
  const filteredWindows = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return windowsList;
    return windowsList.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        w.processName.toLowerCase().includes(q)
    );
  }, [searchFilter, windowsList]);

  // Match saved app for 1-click reconnect banner
  const reconnectMatch = useMemo(() => {
    if (boundWindow || (!object.processName && !object.windowTitle)) return null;
    const pLower = (object.processName || '').toLowerCase();
    const tLower = (object.windowTitle || '').toLowerCase();
    return (
      windowsList.find((w) => pLower && w.processName.toLowerCase() === pLower) ??
      windowsList.find((w) => tLower && w.title.toLowerCase().includes(tLower.slice(0, 18))) ??
      null
    );
  }, [boundWindow, object.processName, object.windowTitle, windowsList]);

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      accentColor="#8b5cf6"
      minWidth={420}
      minHeight={340}
      dockSide={dockSide}
      dockWidth={dockWidth}
      onDockWidthChange={handleDockWidthChange}
      icon={<AppWindow className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />}
      badge={
        dockSide ? (
          <span
            data-testid="desktop-app-pinned-badge"
            className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
          >
            <Pin className="h-2.5 w-2.5" />
            PINNED
          </span>
        ) : displayMode === 'native' && boundWindow && nativeStatus === 'synced' ? (
          <span
            data-testid="desktop-app-native-active-badge"
            className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            NATIVE SYNC
          </span>
        ) : (
          <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
            WINDOWS APP
          </span>
        )
      }
      headerActions={
        <div className="flex items-center gap-0.5">
          {canEdit && (
            <>
              <button
                type="button"
                data-testid="desktop-app-dock-left-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleDock('left');
                }}
                title="Pin aplikasi ke sisi kiri layar"
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                  dockSide === 'left'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700'
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="desktop-app-dock-right-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleDock('right');
                }}
                title="Pin aplikasi ke sisi kanan layar"
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                  dockSide === 'right'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700'
                }`}
              >
                <PanelRight className="h-3.5 w-3.5" />
              </button>
              {dockSide && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleDock(null);
                  }}
                  title="Lepas pin kembali ke kanvas"
                  className="inline-flex h-6 items-center gap-1 rounded-md bg-slate-200/80 px-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200"
                >
                  <PinOff className="h-3 w-3" />
                  Lepas
                </button>
              )}
            </>
          )}
        </div>
      }
    >
      <div
        data-testid="desktop-app-widget-body"
        data-display-mode={displayMode}
        data-native-status={nativeStatus}
        data-bound-hwnd={boundWindow?.hwnd ?? ''}
        onWheel={(e) => e.stopPropagation()}
        className="flex h-full flex-col bg-slate-950 text-slate-100"
      >
        {/* Top Control Bar (Always above the native window slot so controls stay 100% clickable!) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 bg-slate-900/95 px-2.5 py-1.5">
          {/* Mode Switcher: Live 60 FPS vs Native Synced Window */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-0.5 ring-1 ring-slate-800">
            <button
              type="button"
              data-testid="desktop-app-mode-live-btn"
              onClick={() => void handleSwitchDisplayMode('live')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-bold transition-colors ${
                displayMode === 'live'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Mode Live 60 FPS — ikut zoom, pan, bisa ditumpuk sticky note & Snip ke kanvas"
            >
              <MonitorPlay className="h-3 w-3" />
              Live 60 FPS
            </button>
            <button
              type="button"
              data-testid="desktop-app-mode-native-btn"
              onClick={() => void handleSwitchDisplayMode('native')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-bold transition-colors ${
                displayMode === 'native'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Mode Native Sync — jendela Windows asli menempel presisi di kartu dan bisa langsung diklik/diketik"
            >
              <MousePointerClick className="h-3 w-3" />
              Native Sync
            </button>
          </div>

          {/* Contextual Actions */}
          <div className="flex flex-wrap items-center gap-1">
            {boundWindow && !pickerOpen && (
              <>
                {displayMode === 'native' ? (
                  <button
                    type="button"
                    data-testid="desktop-app-focus-btn"
                    onClick={() => {
                      pausedByExternalBlurRef.current = false;
                      void runNativeSync(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/20 px-2 py-1 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/35 hover:bg-emerald-600/30"
                    title="Fokus & tempel ulang jendela aplikasi ke bingkai kartu"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Fokus
                  </button>
                ) : (
                  <>
                    {canEdit && (streamActive || (usingFallbackFeed && Boolean(fallbackFrame))) && (
                      <>
                        <button
                          type="button"
                          data-testid="desktop-app-snip-btn"
                          onClick={() => {
                            setSnipMode((v) => !v);
                            setSnipBox(null);
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                            snipMode
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          }`}
                        >
                          <Crop className="h-3 w-3" />
                          {snipMode ? 'Snip: ON' : 'Snip'}
                        </button>
                        <button
                          type="button"
                          data-testid="desktop-app-capture-btn"
                          disabled={capturing}
                          onClick={() => void stampVideoFrameToCanvas()}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                        >
                          {capturing ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Camera className="h-3 w-3" />
                          )}
                          Capture
                        </button>
                      </>
                    )}
                    {isWindowsDesktop && (
                      <button
                        type="button"
                        onClick={() => void bridge?.focusNativeWindow?.(boundWindow.hwnd)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
                        title="Bawa jendela aplikasi ke depan"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Buka
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  data-testid="desktop-app-change-btn"
                  onClick={async () => {
                    await releaseBoundWindow();
                    setPickerOpen(true);
                    void refreshWindowsList();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
                >
                  <Layers className="h-3 w-3" />
                  Ganti App
                </button>
              </>
            )}

            {pickerOpen && boundWindow && (
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
              >
                <X className="h-3 w-3" />
                Kembali
              </button>
            )}
          </div>
        </div>

        {/* Main Viewport / Picker Body */}
        {pickerOpen || !boundWindow ? (
          <div
            data-testid="desktop-app-picker"
            className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3"
          >
            {!isWindowsDesktop ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-6 text-center">
                <Monitor className="h-9 w-9 text-violet-400" />
                <div className="max-w-sm space-y-1">
                  <h4 className="text-sm font-bold text-white">
                    Windows Desktop App (Live + Native Sync)
                  </h4>
                  <p className="text-xs text-slate-400">
                    Mode <strong>Native Synced Window</strong> &amp; peluncur <code>.exe</code> bekerja di <strong>OpenBoard Desktop (Windows)</strong>. Di browser biasa kamu tetap bisa memakai Mirror jendela 60 FPS.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBoundWindow({
                      hwnd: 0,
                      pid: 0,
                      processName: 'ScreenMirror',
                      title: 'Browser Window Mirror',
                      minimized: false,
                      maximized: false,
                      rect: { x: 0, y: 0, width: 800, height: 600 },
                      sourceId: '',
                    });
                    setPickerOpen(false);
                    void startLiveStreamForWindow(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-500"
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  Mulai Mirror Jendela (Web)
                </button>
              </div>
            ) : (
              <>
                {/* Smart 1-Click Reconnect Banner for Saved Boards */}
                {(reconnectMatch || object.executablePath) && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-violet-200">
                        Aplikasi tersimpan: {object.title}
                      </div>
                      <div className="truncate text-[10px] text-violet-300/80">
                        {reconnectMatch
                          ? `Terdeteksi sedang terbuka (${reconnectMatch.title})`
                          : object.executablePath}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {reconnectMatch && (
                        <button
                          type="button"
                          onClick={() => void attachWindow(reconnectMatch, displayMode)}
                          className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-violet-500"
                        >
                          <Play className="h-3 w-3" />
                          Sambungkan
                        </button>
                      )}
                      {object.executablePath && !reconnectMatch && (
                        <button
                          type="button"
                          disabled={Boolean(launchingTarget)}
                          onClick={() =>
                            void handleLaunchApp(object.executablePath!, object.title)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          Luncurkan Ulang
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Launch .exe / Shortcut + Quick Windows App Presets */}
                <div className="mb-3 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                      <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                      Luncurkan Aplikasi Windows Langsung ke Kanvas
                    </span>
                    <button
                      type="button"
                      data-testid="desktop-app-browse-exe-btn"
                      disabled={Boolean(launchingTarget)}
                      onClick={() => void handleBrowseExe()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-xs transition hover:bg-violet-500 disabled:opacity-50"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Pilih File .exe / Shortcut
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_WINDOWS_APPS.map((preset) => {
                      const isLaunching = launchingTarget === preset.label;
                      return (
                        <button
                          key={preset.cmd}
                          type="button"
                          data-testid={`quick-launch-${preset.cmd.replace(/\./g, '-')}`}
                          disabled={Boolean(launchingTarget)}
                          onClick={() => void handleLaunchApp(preset.cmd, preset.label)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1 text-[10.5px] font-semibold text-slate-200 transition hover:border-violet-400/70 hover:bg-violet-500/15 hover:text-white disabled:opacity-50"
                        >
                          {isLaunching ? (
                            <Loader2 className="h-3 w-3 animate-spin text-violet-400" />
                          ) : preset.cmd === 'powershell.exe' ? (
                            <Terminal className="h-3 w-3 text-sky-400" />
                          ) : (
                            <AppWindow className="h-3 w-3 text-violet-400" />
                          )}
                          <span>{preset.label}</span>
                          <span className="rounded bg-white/10 px-1 text-[8.5px] text-slate-400">
                            {preset.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Open Windows List Header + Search + Refresh */}
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      placeholder="Cari jendela yang sedang terbuka (Photoshop, Blender, VS Code, Chrome...)"
                      className="w-full rounded-lg border border-slate-800 bg-slate-900 py-1.5 pr-2.5 pl-7 text-[11px] text-white outline-none focus:border-violet-500 select-text"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="desktop-app-refresh-windows-btn"
                    disabled={loadingList}
                    onClick={() => void refreshWindowsList()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingList ? 'animate-spin' : ''}`}
                    />
                    Refresh
                  </button>
                </div>

                {/* Live Thumbnail Window Grid */}
                {loadingList && windowsList.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center gap-2 py-8 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                    Memindai jendela aplikasi Windows yang terbuka...
                  </div>
                ) : filteredWindows.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-800 py-8 text-center">
                    <AppWindow className="h-6 w-6 text-slate-600" />
                    <p className="text-xs font-medium text-slate-400">
                      Belum ada jendela aplikasi lain yang cocok.
                    </p>
                    <p className="text-[10.5px] text-slate-500">
                      Buka aplikasi di Windows atau klik tombol preset / &ldquo;Pilih File .exe&rdquo; di atas.
                    </p>
                  </div>
                ) : (
                  <div
                    data-testid="desktop-app-windows-grid"
                    className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                  >
                    {filteredWindows.map((win) => (
                      <button
                        key={win.hwnd}
                        type="button"
                        data-testid={`desktop-window-item-${win.hwnd}`}
                        onClick={() => void attachWindow(win, displayMode)}
                        className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90 text-left transition hover:border-violet-400 hover:bg-slate-800/90"
                      >
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950">
                          {win.thumbnailDataUrl ? (
                            <img
                              src={win.thumbnailDataUrl}
                              alt={win.title}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-600">
                              <AppWindow className="h-7 w-7" />
                            </div>
                          )}
                          {win.minimized && (
                            <span className="absolute top-1.5 right-1.5 rounded bg-amber-500/85 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-950">
                              Minimized
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 px-2 py-1.5">
                          {win.appIconDataUrl ? (
                            <img
                              src={win.appIconDataUrl}
                              alt=""
                              className="h-4 w-4 shrink-0 rounded-xs object-contain"
                            />
                          ) : (
                            <AppWindow className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] font-semibold text-white">
                              {win.title}
                            </div>
                            <div className="truncate text-[9px] text-slate-400">
                              {win.processName || `PID ${win.pid}`}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          /* Active Bound App Viewport Slot (Live 60 FPS Mirror + Native Synced Slot) */
          <div
            ref={slotRef}
            data-testid="desktop-app-slot"
            onDoubleClick={() => {
              if (displayMode === 'live' && isWindowsDesktop) {
                void handleSwitchDisplayMode('native');
              }
            }}
            className="relative min-h-0 flex-1 overflow-hidden bg-slate-950"
          >
            {/* Live 60 FPS Mirror Video Layer (visible in Live Mode & whenever Native Mode auto-pauses) */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-contain transition-opacity duration-150 ${
                streamActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* High-Compatibility DWM/GDI Live Feed Fallback Layer */}
            {!streamActive && usingFallbackFeed && fallbackFrame && (
              <img
                data-testid="desktop-app-live-fallback-img"
                src={fallbackFrame.dataUrl}
                alt={boundWindow.title}
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain select-none"
              />
            )}

            {/* Fallback backdrop if neither WebRTC nor DWM feed has started yet */}
            {!streamActive && !(usingFallbackFeed && fallbackFrame) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/90 p-5 text-center">
                {boundWindow.thumbnailDataUrl && (
                  <img
                    src={boundWindow.thumbnailDataUrl}
                    alt=""
                    className="max-h-40 rounded-lg border border-slate-800 opacity-55"
                  />
                )}
                <div className="text-xs font-semibold text-slate-200">
                  {boundWindow.title}
                </div>
                {streamError ? (
                  <p className="max-w-xs text-[11px] text-amber-300">
                    {streamError}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    {displayMode === 'native'
                      ? 'Jendela Windows asli disinkronkan di area ini.'
                      : 'Menghubungkan Live Mirror 60 FPS...'}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void startLiveStreamForWindow(boundWindow)}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-violet-500"
                >
                  <RefreshCw className="h-3 w-3" />
                  Muat Ulang Stream 60 FPS
                </button>
              </div>
            )}

            {/* Native Sync Status Backdrop & Auto-Pause Banner */}
            {displayMode === 'native' && nativeStatus === 'synced' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 text-center">
                <div className="rounded-2xl border border-emerald-500/35 bg-slate-900/90 px-4 py-3 shadow-xl">
                  <div className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    Native Synced Window Aktif
                  </div>
                  <p className="mt-1 text-[10.5px] text-slate-400">
                    {boundWindow.title} menempel persisi di slot ini
                  </p>
                </div>
              </div>
            )}

            {displayMode === 'native' &&
              (nativeStatus === 'paused-zoom' ||
                nativeStatus === 'paused-modal' ||
                nativeStatus === 'paused-blur') && (
                <div
                  data-testid="desktop-app-autopause-banner"
                  className="absolute right-2.5 bottom-2.5 left-2.5 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-slate-950/90 px-3 py-1.5 text-[10.5px] text-amber-200 shadow-lg backdrop-blur-md"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    {nativeStatus === 'paused-zoom'
                      ? 'Auto-Live 60 FPS (zoom terlalu jauh atau kartu terlalu kecil) — perbesar untuk Native Sync.'
                      : nativeStatus === 'paused-modal'
                        ? 'Auto-Live sementara saat dialog terbuka.'
                        : 'Native Sync dijeda saat pindah aplikasi — klik Aktifkan untuk menempel lagi.'}
                  </span>
                  {nativeStatus === 'paused-blur' && (
                    <button
                      type="button"
                      onClick={() => {
                        pausedByExternalBlurRef.current = false;
                        void runNativeSync(true);
                      }}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
                    >
                      Aktifkan Native
                    </button>
                  )}
                </div>
              )}

            {/* Live Mode Quick Hint Pill */}
            {displayMode === 'live' &&
              (streamActive || (usingFallbackFeed && Boolean(fallbackFrame))) &&
              !snipMode && (
                <div className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-full border border-white/10 bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-md">
                  {streamActive ? 'Live 60 FPS' : 'Live Mirror'} · Double-klik untuk{' '}
                  <strong>Native Sync Interaktif</strong>
                </div>
              )}

            {/* Snip Area Drag Overlay */}
            {snipMode && (
              <div
                data-testid="desktop-app-snip-overlay"
                onPointerDown={handleSnipPointerDown}
                onPointerMove={handleSnipPointerMove}
                onPointerUp={handleSnipPointerUp}
                className="absolute inset-0 z-30 cursor-crosshair bg-slate-950/20 select-none"
              >
                <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/90 px-3 py-1 text-[10px] font-semibold text-white shadow-lg ring-1 ring-white/15">
                  Tarik kotak di area aplikasi untuk Snip → langsung masuk Kanvas
                </div>
                {normalizedSnip &&
                  normalizedSnip.width > 0.005 &&
                  normalizedSnip.height > 0.005 && (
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
        )}
      </div>
    </FormatWidgetFrame>
  );
};
