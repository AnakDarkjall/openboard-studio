import {
  Camera,
  Cast,
  Crop,
  GripVertical,
  Images,
  Link2,
  Loader2,
  MousePointerClick,
  Plus,
  RefreshCw,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useCollaborationStore } from '../../../store/collaborationStore';
import { useToastStore } from '../../../store/toastStore';
import { OPENBOARD_IMAGE_DRAG_MIME } from '../../../utils/imageUpload';

export interface LiveChromiumMeta {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
}

export interface LiveHoveredImage {
  kind: 'img' | 'bg' | 'canvas' | 'svg';
  url: string | null;
  dataUrl?: string;
  alt: string;
  rect: { x: number; y: number; width: number; height: number };
  naturalWidth: number;
  naturalHeight: number;
}

export interface LiveChromiumPaneHandle {
  navigate: (urlOrQuery: string) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  extractLiveImages: () => void;
  captureViewport: () => void;
}

interface LiveChromiumPaneProps {
  initialUrl: string;
  boardId: string | null;
  canEdit: boolean;
  onMetaChange: (meta: LiveChromiumMeta) => void;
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
  onStampLinkCard: () => void;
  onSwitchToMirror?: () => void;
}

function buildLiveBrowserWsUrl(params: {
  url: string;
  width: number;
  height: number;
  boardId: string | null;
  shareToken: string | null;
}): string {
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  let wsOrigin: string;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const u = new URL(apiBase);
    wsOrigin = `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`;
  } else {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsOrigin = `${proto}//${window.location.host}`;
  }

  const qs = new URLSearchParams();
  qs.set('url', params.url || 'https://www.google.com');
  qs.set('w', String(params.width));
  qs.set('h', String(params.height));
  if (params.boardId) qs.set('boardId', params.boardId);
  if (params.shareToken) qs.set('share', params.shareToken);
  return `${wsOrigin}/ws/live-browser?${qs.toString()}`;
}

function clampSize(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val) || val <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export const LiveChromiumPane = forwardRef<LiveChromiumPaneHandle, LiveChromiumPaneProps>(
  function LiveChromiumPane(
    {
      initialUrl,
      boardId,
      canEdit,
      onMetaChange,
      onLiveImagesExtracted,
      onStampImage,
      onStampLinkCard,
      onSwitchToMirror,
    },
    ref
  ) {
    const shareToken = useCollaborationStore((s) => s.shareToken);
    const pushToast = useToastStore((s) => s.pushToast);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const streamSizeRef = useRef({ width: 760, height: 460 });
    const lastMoveSentAtRef = useRef(0);
    const lastInspectSentAtRef = useRef(0);
    const paintingRef = useRef(false);
    const pendingFrameRef = useRef<ArrayBuffer | null>(null);
    const initialUrlRef = useRef(initialUrl);

    const [connectionState, setConnectionState] = useState<
      'connecting' | 'launching' | 'ready' | 'closed' | 'error'
    >('connecting');
    const [statusMessage, setStatusMessage] = useState('Menghubungkan ke Live Chromium...');
    const [engineName, setEngineName] = useState<string>('chrome');
    const [hasFirstFrame, setHasFirstFrame] = useState(false);
    const [streamSize, setStreamSize] = useState({ width: 760, height: 460 });
    const [reconnectNonce, setReconnectNonce] = useState(0);

    // Interactive Grab / Snip modes
    const [pickMode, setPickMode] = useState(false);
    const [snipMode, setSnipMode] = useState(false);
    const [hoveredImage, setHoveredImage] = useState<LiveHoveredImage | null>(null);
    const [snipRect, setSnipRect] = useState<{
      startX: number;
      startY: number;
      endX: number;
      endY: number;
    } | null>(null);
    const [busyAction, setBusyAction] = useState<'extract' | 'capture' | 'grab' | null>(null);
    const [isCanvasFocused, setIsCanvasFocused] = useState(false);
    const [activeUrl, setActiveUrl] = useState(initialUrl);

    // Keep latest callbacks in refs so WS stays stable across re-renders
    const callbacksRef = useRef({
      onMetaChange,
      onLiveImagesExtracted,
      onStampImage,
      pushToast,
    });
    callbacksRef.current = {
      onMetaChange,
      onLiveImagesExtracted,
      onStampImage,
      pushToast,
    };

    const sendCommand = useCallback((payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return true;
      }
      return false;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        navigate: (urlOrQuery: string) => {
          setHoveredImage(null);
          sendCommand({ type: 'navigate', url: urlOrQuery });
        },
        goBack: () => {
          setHoveredImage(null);
          sendCommand({ type: 'back' });
        },
        goForward: () => {
          setHoveredImage(null);
          sendCommand({ type: 'forward' });
        },
        reload: () => {
          setHoveredImage(null);
          sendCommand({ type: 'reload' });
        },
        extractLiveImages: () => {
          setBusyAction('extract');
          sendCommand({ type: 'extract_live_images' });
        },
        captureViewport: () => {
          setBusyAction('capture');
          sendCommand({ type: 'capture_viewport' });
        },
      }),
      [sendCommand]
    );

    const paintBinaryFrame = useCallback(async (buffer: ArrayBuffer) => {
      if (paintingRef.current) {
        pendingFrameRef.current = buffer;
        return;
      }
      paintingRef.current = true;
      try {
        let current: ArrayBuffer | null = buffer;
        while (current) {
          pendingFrameRef.current = null;
          const canvas = canvasRef.current;
          if (!canvas) break;
          const ctx = canvas.getContext('2d');
          if (!ctx) break;

          const blob = new Blob([current], { type: 'image/jpeg' });
          if (typeof createImageBitmap === 'function') {
            const bitmap = await createImageBitmap(blob);
            try {
              if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
                canvas.width = bitmap.width;
                canvas.height = bitmap.height;
              }
              ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
              setHasFirstFrame(true);
            } finally {
              bitmap.close();
            }
          }
          current = pendingFrameRef.current;
        }
      } catch {
        // Ignore transient decode failure on partial frame
      } finally {
        paintingRef.current = false;
      }
    }, []);

    // Connect Live Chromium WebSocket on mount / reconnect
    useEffect(() => {
      const container = containerRef.current;
      const initW = clampSize(container?.clientWidth ?? 760, 360, 1440, 760);
      const initH = clampSize(container?.clientHeight ?? 460, 260, 1000, 460);
      streamSizeRef.current = { width: initW, height: initH };
      setStreamSize({ width: initW, height: initH });
      setHasFirstFrame(false);
      setHoveredImage(null);
      setConnectionState('connecting');
      setStatusMessage('Menghubungkan ke Live Chromium...');

      const wsUrl = buildLiveBrowserWsUrl({
        url: initialUrlRef.current || 'https://www.google.com',
        width: initW,
        height: initH,
        boardId,
        shareToken,
      });

      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionState('launching');
        setStatusMessage('Menyalakan browser Chromium lokal...');
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          void paintBinaryFrame(event.data);
          return;
        }
        if (typeof event.data !== 'string') return;

        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';
        if (type === 'status') {
          const state = String(msg.state ?? '');
          if (state === 'launching') {
            setConnectionState('launching');
            setStatusMessage(
              typeof msg.message === 'string'
                ? msg.message
                : 'Menyalakan Live Chromium lokal...'
            );
          } else if (state === 'ready') {
            setConnectionState('ready');
            if (typeof msg.engine === 'string') setEngineName(msg.engine);
          } else if (state === 'idle_closed') {
            setConnectionState('closed');
            setStatusMessage(
              typeof msg.message === 'string'
                ? msg.message
                : 'Sesi Live Chromium ditutup otomatis karena idle.'
            );
          }
        } else if (type === 'meta') {
          const vp = msg.viewport as { width?: number; height?: number } | undefined;
          if (vp?.width && vp?.height) {
            streamSizeRef.current = { width: vp.width, height: vp.height };
            setStreamSize({ width: vp.width, height: vp.height });
          }
          const nextUrl = typeof msg.url === 'string' ? msg.url : '';
          if (nextUrl) setActiveUrl(nextUrl);
          callbacksRef.current.onMetaChange({
            url: nextUrl,
            title: typeof msg.title === 'string' ? msg.title : '',
            canGoBack: Boolean(msg.canGoBack),
            canGoForward: Boolean(msg.canGoForward),
            loading: Boolean(msg.loading),
          });
        } else if (type === 'hover_image') {
          const img = msg.image as LiveHoveredImage | null;
          setHoveredImage(img ?? null);
        } else if (type === 'picked_image') {
          setBusyAction(null);
          const img = msg.image as LiveHoveredImage | null;
          if (!img || (!img.url && !img.dataUrl)) {
            callbacksRef.current.pushToast({
              title: 'Tidak ada gambar ditemukan di posisi klik tersebut',
              variant: 'info',
            });
            return;
          }
          void callbacksRef.current.onStampImage({
            url: img.url || img.dataUrl!,
            fallbackDataUrl: img.dataUrl,
            alt: img.alt || 'Live Browser Photo',
            width: img.naturalWidth || img.rect.width,
            height: img.naturalHeight || img.rect.height,
          });
        } else if (type === 'live_images') {
          setBusyAction(null);
          const images = Array.isArray(msg.images)
            ? (msg.images as Array<{
                url: string;
                alt: string;
                width: number;
                height: number;
              }>)
            : [];
          callbacksRef.current.onLiveImagesExtracted({
            url: typeof msg.url === 'string' ? msg.url : '',
            title: typeof msg.title === 'string' ? msg.title : 'Live Web',
            images,
          });
        } else if (type === 'captured_screenshot') {
          setBusyAction(null);
          const dataUrl = typeof msg.dataUrl === 'string' ? msg.dataUrl : '';
          if (dataUrl) {
            void callbacksRef.current.onStampImage({
              url: dataUrl,
              fallbackDataUrl: dataUrl,
              alt:
                typeof msg.title === 'string' && msg.title.trim()
                  ? `${msg.title.trim().slice(0, 40)} (Capture)`
                  : 'Live Browser Capture',
              width: typeof msg.width === 'number' ? msg.width : streamSizeRef.current.width,
              height: typeof msg.height === 'number' ? msg.height : streamSizeRef.current.height,
            });
          }
        } else if (type === 'error') {
          setBusyAction(null);
          const code = String(msg.code ?? '');
          const message =
            typeof msg.message === 'string' ? msg.message : 'Terjadi kesalahan pada Live Chromium.';
          if (
            code === 'CHROMIUM_UNAVAILABLE' ||
            code === 'UNAUTHORIZED' ||
            code === 'MAX_SESSIONS_REACHED'
          ) {
            setConnectionState('error');
            setStatusMessage(message);
          } else {
            callbacksRef.current.pushToast({ title: message, variant: 'error' });
          }
        }
      };

      ws.onerror = () => {
        setConnectionState((prev) => (prev === 'error' ? prev : 'error'));
        setStatusMessage(
          'Tidak bisa terhubung ke Live Chromium server. Pastikan server backend (localhost:4000) berjalan.'
        );
      };

      ws.onclose = () => {
        setConnectionState((prev) =>
          prev === 'error' || prev === 'closed' ? prev : 'closed'
        );
      };

      return () => {
        wsRef.current = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      };
    }, [boardId, shareToken, reconnectNonce, paintBinaryFrame]);

    // Sync Chromium viewport size whenever user resizes the widget on canvas
    useEffect(() => {
      const container = containerRef.current;
      if (!container || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextW = clampSize(entry.contentRect.width, 360, 1440, streamSizeRef.current.width);
        const nextH = clampSize(entry.contentRect.height, 260, 1000, streamSizeRef.current.height);
        if (
          Math.abs(nextW - streamSizeRef.current.width) >= 12 ||
          Math.abs(nextH - streamSizeRef.current.height) >= 12
        ) {
          streamSizeRef.current = { width: nextW, height: nextH };
          setStreamSize({ width: nextW, height: nextH });
          sendCommand({ type: 'resize', width: nextW, height: nextH });
        }
      });

      observer.observe(container);
      return () => observer.disconnect();
    }, [sendCommand]);

    const mapClientToStreamCoords = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
      const x = Math.max(
        0,
        Math.min(
          streamSizeRef.current.width,
          Math.round(((clientX - rect.left) / rect.width) * streamSizeRef.current.width)
        )
      );
      const y = Math.max(
        0,
        Math.min(
          streamSizeRef.current.height,
          Math.round(((clientY - rect.top) / rect.height) * streamSizeRef.current.height)
        )
      );
      return { x, y };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      canvasRef.current?.focus({ preventScroll: true });
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);

      if (snipMode) {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setSnipRect({ startX: x, startY: y, endX: x, endY: y });
        return;
      }

      if (pickMode || e.altKey) {
        e.preventDefault();
        setBusyAction('grab');
        sendCommand({ type: 'grab_point', x, y, captureClip: true });
        return;
      }

      const button = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      sendCommand({ type: 'mouse', action: 'down', x, y, button });
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);

      if (snipMode && snipRect) {
        setSnipRect((prev) => (prev ? { ...prev, endX: x, endY: y } : null));
        return;
      }

      const now = performance.now();
      if (pickMode || e.altKey) {
        if (now - lastInspectSentAtRef.current >= 140) {
          lastInspectSentAtRef.current = now;
          sendCommand({ type: 'inspect_point', x, y });
        }
        return;
      }

      if (now - lastMoveSentAtRef.current >= 32) {
        lastMoveSentAtRef.current = now;
        sendCommand({ type: 'mouse', action: 'move', x, y });
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);

      if (snipMode && snipRect) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release mismatch
        }
        const left = Math.min(snipRect.startX, x);
        const top = Math.min(snipRect.startY, y);
        const width = Math.abs(x - snipRect.startX);
        const height = Math.abs(y - snipRect.startY);
        setSnipRect(null);
        setSnipMode(false);
        if (width >= 24 && height >= 24) {
          setBusyAction('capture');
          sendCommand({
            type: 'capture_viewport',
            clip: { x: left, y: top, width, height },
          });
        }
        return;
      }

      if (pickMode || e.altKey) return;

      const button = e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left';
      sendCommand({ type: 'mouse', action: 'up', x, y, button });
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (pickMode || snipMode) return;
      e.stopPropagation();
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);
      sendCommand({ type: 'mouse', action: 'dblclick', x, y });
    };

    const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (!canEdit) return;
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);
      setBusyAction('grab');
      sendCommand({ type: 'grab_point', x, y, captureClip: true });
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      if (hoveredImage) setHoveredImage(null);
      const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);
      sendCommand({
        type: 'wheel',
        x,
        y,
        deltaX: Math.round(e.deltaX),
        deltaY: Math.round(e.deltaY),
      });
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
      // Never let OpenBoard global shortcuts fire while user is typing in Live Chromium!
      e.stopPropagation();

      if (e.key === 'Escape' && (pickMode || snipMode)) {
        e.preventDefault();
        setPickMode(false);
        setSnipMode(false);
        setHoveredImage(null);
        setSnipRect(null);
        return;
      }

      // Let browser native paste event fire on Ctrl+V / Cmd+V so onPaste handles clipboard text
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        return;
      }

      if (
        e.key === 'Backspace' ||
        e.key === 'Tab' ||
        e.key === ' ' ||
        e.key.startsWith('Arrow') ||
        e.key === 'Delete' ||
        e.key === 'Enter'
      ) {
        e.preventDefault();
      }

      sendCommand({
        type: 'key',
        action: 'down',
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
      });
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLCanvasElement>) => {
      e.stopPropagation();
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      if (text) {
        sendCommand({ type: 'paste', text });
      }
    };

    const handleDragHoveredImageStart = (e: React.DragEvent<HTMLDivElement>) => {
      if (!hoveredImage) return;
      e.stopPropagation();
      const primaryUrl = hoveredImage.url || hoveredImage.dataUrl || '';
      if (!primaryUrl) return;
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData(
        OPENBOARD_IMAGE_DRAG_MIME,
        JSON.stringify({
          url: primaryUrl,
          fallbackDataUrl: hoveredImage.dataUrl,
          alt: hoveredImage.alt,
          width: hoveredImage.naturalWidth || hoveredImage.rect.width,
          height: hoveredImage.naturalHeight || hoveredImage.rect.height,
        })
      );
      if (/^https?:\/\//i.test(primaryUrl)) {
        e.dataTransfer.setData('text/uri-list', primaryUrl);
      }
    };

    const normalizedSnip = snipRect
      ? {
          left: Math.min(snipRect.startX, snipRect.endX),
          top: Math.min(snipRect.startY, snipRect.endY),
          width: Math.abs(snipRect.endX - snipRect.startX),
          height: Math.abs(snipRect.endY - snipRect.startY),
        }
      : null;

    const isGoogleAuthPage = /(^https?:\/\/)?accounts\.google\./i.test(activeUrl);

    return (
      <div
        data-testid="live-chromium-pane"
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-950"
      >
        {/* Helpful security tip when user opens Google Sign-In inside Live Chromium */}
        {isGoogleAuthPage && onSwitchToMirror && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/90 px-3 py-1.5 text-[11px] text-amber-100">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              Google memblokir login akun Gmail di browser headless. Login aman di Chrome aslimu lalu gunakan <strong>Mirror Chrome</strong>!
            </span>
            <button
              type="button"
              onClick={onSwitchToMirror}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-500"
            >
              <Cast className="h-3 w-3" />
              Buka Mirror Chrome
            </button>
          </div>
        )}
        {/* Live Chromium Viewport Canvas */}
        <div
          ref={containerRef}
          onMouseLeave={() => {
            if (!pickMode) setHoveredImage(null);
          }}
          className="relative min-h-0 flex-1 overflow-hidden bg-slate-900 select-none"
        >
          <canvas
            ref={canvasRef}
            data-testid="live-chromium-canvas"
            tabIndex={0}
            width={streamSize.width}
            height={streamSize.height}
            onFocus={() => setIsCanvasFocused(true)}
            onBlur={() => setIsCanvasFocused(false)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleContextMenu}
            onWheel={handleWheel}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            className={`block h-full w-full outline-none ${
              snipMode
                ? 'cursor-crosshair'
                : pickMode
                  ? 'cursor-copy'
                  : 'cursor-default'
            }`}
          />

          {/* Interactive Draggable Highlight Overlay over Hovered Image in Pick Mode! */}
          {pickMode && hoveredImage && hoveredImage.rect.width >= 24 && hoveredImage.rect.height >= 24 && (
            <div
              data-testid="live-chromium-hovered-image"
              draggable={canEdit}
              onDragStart={handleDragHoveredImageStart}
              onPointerMove={(e) => {
                // Allow moving cursor outside the image to update hover detection smoothly
                const { x, y } = mapClientToStreamCoords(e.clientX, e.clientY);
                const now = performance.now();
                if (now - lastInspectSentAtRef.current >= 160) {
                  lastInspectSentAtRef.current = now;
                  sendCommand({ type: 'inspect_point', x, y });
                }
              }}
              style={{
                left: `${(hoveredImage.rect.x / streamSize.width) * 100}%`,
                top: `${(hoveredImage.rect.y / streamSize.height) * 100}%`,
                width: `${(hoveredImage.rect.width / streamSize.width) * 100}%`,
                height: `${(hoveredImage.rect.height / streamSize.height) * 100}%`,
              }}
              className="group absolute z-20 cursor-grab rounded-lg border-2 border-dashed border-sky-400 bg-sky-500/15 shadow-[0_0_0_2px_rgba(14,165,233,0.35)] transition-all active:cursor-grabbing"
            >
              <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-slate-950/85 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md backdrop-blur-xs">
                <GripVertical className="h-3 w-3 text-sky-400" />
                <span>Seret ke Kanvas</span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  data-testid="live-chromium-stamp-hovered-btn"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const primaryUrl = hoveredImage.url || hoveredImage.dataUrl;
                    if (!primaryUrl) return;
                    void onStampImage({
                      url: primaryUrl,
                      fallbackDataUrl: hoveredImage.dataUrl,
                      alt: hoveredImage.alt,
                      width: hoveredImage.naturalWidth || hoveredImage.rect.width,
                      height: hoveredImage.naturalHeight || hoveredImage.rect.height,
                    });
                  }}
                  className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg hover:bg-sky-500"
                >
                  <Plus className="h-3 w-3" />
                  Kanvas
                </button>
              )}
            </div>
          )}

          {/* Active Snip Area Drag Selection Box */}
          {snipMode && normalizedSnip && normalizedSnip.width > 4 && normalizedSnip.height > 4 && (
            <div
              style={{
                left: `${(normalizedSnip.left / streamSize.width) * 100}%`,
                top: `${(normalizedSnip.top / streamSize.height) * 100}%`,
                width: `${(normalizedSnip.width / streamSize.width) * 100}%`,
                height: `${(normalizedSnip.height / streamSize.height) * 100}%`,
              }}
              className="pointer-events-none absolute z-30 border-2 border-dashed border-emerald-400 bg-emerald-400/15 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
            >
              <span className="font-mono-num absolute -top-5 left-0 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                {normalizedSnip.width}×{normalizedSnip.height}
              </span>
            </div>
          )}

          {/* Mode Instruction Floating Banner */}
          {(pickMode || snipMode) && connectionState === 'ready' && (
            <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 rounded-full bg-slate-950/90 px-3 py-1 text-[10px] font-semibold text-white shadow-lg ring-1 ring-white/15 backdrop-blur-xs">
              {snipMode
                ? 'Tarik kotak di area layar mana pun untuk Snip -> langsung masuk Kanvas (Esc batal)'
                : 'Arahkan kursor ke foto -> Seret keluar ke Kanvas atau klik + Kanvas (Esc batal)'}
            </div>
          )}

          {/* Loading / Connecting / Closed / Error Overlay */}
          {(connectionState !== 'ready' || !hasFirstFrame) && (
            <div
              data-testid="live-chromium-status-overlay"
              className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-slate-200 backdrop-blur-xs"
            >
              {connectionState === 'error' || connectionState === 'closed' ? (
                <>
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
                    <WifiOff className="h-5 w-5" />
                  </div>
                  <p className="max-w-sm text-xs font-medium text-slate-200">
                    {statusMessage}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReconnectNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sambungkan Ulang Live Chromium
                  </button>
                </>
              ) : (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                  <p className="text-xs font-semibold text-slate-100">{statusMessage}</p>
                  <p className="max-w-xs text-[10px] text-slate-400">
                    Menjalankan browser Chromium sungguhan secara lokal — Google, Pinterest, Instagram &amp; semua situs web terbuka tanpa blokir iframe.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Bottom Live Chromium Control & Image Grabber Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5">
            <span
              data-testid="live-chromium-connection-badge"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                connectionState === 'ready'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
              }`}
            >
              <Wifi className="h-2.5 w-2.5" />
              {connectionState === 'ready'
                ? `LIVE · ${engineName.toUpperCase()}`
                : 'CONNECTING'}
            </span>
            <span className="hidden text-[10px] text-slate-400 sm:inline">
              {isCanvasFocused
                ? 'Keyboard aktif · Klik kanan foto = +Kanvas'
                : 'Klik layar untuk interaksi & mengetik'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {canEdit && (
              <>
                <button
                  type="button"
                  data-testid="live-chromium-pick-mode-btn"
                  onClick={() => {
                    setSnipMode(false);
                    setSnipRect(null);
                    setPickMode((v) => {
                      if (v) setHoveredImage(null);
                      return !v;
                    });
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                    pickMode
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300'
                  }`}
                >
                  <MousePointerClick className="h-3 w-3" />
                  {pickMode ? 'Mode Seret: ON' : 'Seret Foto'}
                </button>

                <button
                  type="button"
                  data-testid="live-chromium-snip-btn"
                  onClick={() => {
                    setPickMode(false);
                    setHoveredImage(null);
                    setSnipMode((v) => !v);
                    setSnipRect(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                    snipMode
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Crop className="h-3 w-3" />
                  Snip Area
                </button>

                <button
                  type="button"
                  data-testid="live-chromium-capture-btn"
                  disabled={busyAction === 'capture' || connectionState !== 'ready'}
                  onClick={() => {
                    setBusyAction('capture');
                    sendCommand({ type: 'capture_viewport' });
                  }}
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
              data-testid="live-chromium-extract-btn"
              disabled={busyAction === 'extract' || connectionState !== 'ready'}
              onClick={() => {
                setBusyAction('extract');
                sendCommand({ type: 'extract_live_images' });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {busyAction === 'extract' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Images className="h-3 w-3" />
              )}
              Ekstrak Foto
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={onStampLinkCard}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Link2 className="h-3 w-3" />
                Link
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);
