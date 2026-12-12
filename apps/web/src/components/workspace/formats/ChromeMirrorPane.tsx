import {
  Camera,
  Cast,
  Crop,
  Loader2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useToastStore } from '../../../store/toastStore';

export interface VideoCropBox {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Maps a normalized selection rectangle (0..1 within the video container box)
 * onto the exact pixel coordinates of an `object-contain` video frame,
 * accounting cleanly for horizontal or vertical letterboxing.
 */
export function mapOverlaySelectionToVideoCrop(params: {
  boxWidth: number;
  boxHeight: number;
  videoWidth: number;
  videoHeight: number;
  selection: { left: number; top: number; width: number; height: number };
}): VideoCropBox | null {
  const { boxWidth, boxHeight, videoWidth, videoHeight, selection } = params;
  if (
    boxWidth <= 0 ||
    boxHeight <= 0 ||
    videoWidth <= 0 ||
    videoHeight <= 0 ||
    selection.width <= 0 ||
    selection.height <= 0
  ) {
    return null;
  }

  const scale = Math.min(boxWidth / videoWidth, boxHeight / videoHeight);
  const renderedW = videoWidth * scale;
  const renderedH = videoHeight * scale;
  const offsetX = (boxWidth - renderedW) / 2;
  const offsetY = (boxHeight - renderedH) / 2;

  const selLeftPx = selection.left * boxWidth;
  const selTopPx = selection.top * boxHeight;
  const selRightPx = (selection.left + selection.width) * boxWidth;
  const selBottomPx = (selection.top + selection.height) * boxHeight;

  const clampVideoX = (px: number) =>
    Math.max(0, Math.min(videoWidth, Math.round(((px - offsetX) / renderedW) * videoWidth)));
  const clampVideoY = (py: number) =>
    Math.max(0, Math.min(videoHeight, Math.round(((py - offsetY) / renderedH) * videoHeight)));

  const sx = clampVideoX(selLeftPx);
  const sy = clampVideoY(selTopPx);
  const ex = clampVideoX(selRightPx);
  const ey = clampVideoY(selBottomPx);
  const sw = ex - sx;
  const sh = ey - sy;

  if (sw < 16 || sh < 16) return null;
  return { sx, sy, sw, sh };
}

interface ChromeMirrorPaneProps {
  canEdit: boolean;
  onStampImage: (payload: {
    url: string;
    fallbackDataUrl?: string;
    alt: string;
    width?: number;
    height?: number;
  }) => Promise<void> | void;
}

type MirrorState = 'idle' | 'starting' | 'active' | 'error';

export const ChromeMirrorPane: React.FC<ChromeMirrorPaneProps> = ({
  canEdit,
  onStampImage,
}) => {
  const pushToast = useToastStore((s) => s.pushToast);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mirrorState, setMirrorState] = useState<MirrorState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('Tab Chrome Asli');
  const [resolution, setResolution] = useState<{ width: number; height: number } | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [snipMode, setSnipMode] = useState(false);
  const [snipBox, setSnipBox] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [capturing, setCapturing] = useState(false);

  const stopMirrorStream = useCallback((resetToIdle = true) => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsFrozen(false);
    setSnipMode(false);
    setSnipBox(null);
    setResolution(null);
    if (resetToIdle) {
      setMirrorState('idle');
    }
  }, []);

  // Always release the capture stream when the widget unmounts or user switches tabs
  useEffect(() => {
    return () => {
      stopMirrorStream(false);
    };
  }, [stopMirrorStream]);

  // Escape cancels Snip mode cleanly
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

  const startMirror = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setMirrorState('error');
      setErrorMsg(
        'Browser ini belum mendukung fitur Screen/Tab Mirror (getDisplayMedia). Gunakan Google Chrome atau Microsoft Edge terbaru.'
      );
      return;
    }

    setMirrorState('starting');
    setErrorMsg(null);
    setSnipMode(false);
    setSnipBox(null);
    setIsFrozen(false);

    try {
      const constraints: DisplayMediaStreamOptions & {
        preferCurrentTab?: boolean;
        selfBrowserSurface?: string;
      } = {
        video: {
          frameRate: { ideal: 30, max: 60 },
        },
        audio: false,
        preferCurrentTab: false,
        selfBrowserSurface: 'exclude',
      };

      const nextStream = await navigator.mediaDevices.getDisplayMedia(constraints);

      // Cleanly replace any prior stream once the user confirms a new tab/window
      stopMirrorStream(false);
      streamRef.current = nextStream;

      const videoTrack = nextStream.getVideoTracks()[0];
      if (videoTrack) {
        const label = videoTrack.label?.trim() || 'Tab Chrome Asli';
        setSourceLabel(label);
        const settings = videoTrack.getSettings?.();
        if (settings?.width && settings?.height) {
          setResolution({ width: settings.width, height: settings.height });
        }
        videoTrack.onended = () => {
          stopMirrorStream(true);
          pushToast({
            title: 'Live Mirror Tab Chrome dihentikan',
            variant: 'info',
          });
        };
      }

      setMirrorState('active');

      // Attach stream on next frame once <video> is mounted
      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video || streamRef.current !== nextStream) return;
        video.srcObject = nextStream;
        void video.play().catch(() => {});
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        // User simply dismissed the browser picker — return gracefully to previous state
        setMirrorState(streamRef.current ? 'active' : 'idle');
        return;
      }
      setMirrorState('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memulai Live Mirror Tab Chrome.'
      );
    }
  };

  const handleToggleFreeze = () => {
    const video = videoRef.current;
    if (!video || mirrorState !== 'active') return;
    if (isFrozen) {
      void video.play().catch(() => {});
      setIsFrozen(false);
    } else {
      video.pause();
      setIsFrozen(true);
    }
  };

  const captureRegionToCanvas = async (crop?: VideoCropBox) => {
    const video = videoRef.current;
    if (!video || !canEdit) return;
    const vw = video.videoWidth || resolution?.width || 0;
    const vh = video.videoHeight || resolution?.height || 0;
    if (vw <= 0 || vh <= 0) {
      pushToast({
        title: 'Tunggu frame video mirror muncul terlebih dahulu',
        variant: 'info',
      });
      return;
    }

    const sx = crop?.sx ?? 0;
    const sy = crop?.sy ?? 0;
    const sw = crop?.sw ?? vw;
    const sh = crop?.sh ?? vh;

    setCapturing(true);
    try {
      // Cap export dimension cleanly at 1920px so assets stay crisp & fast to sync
      const maxDim = 1920;
      const outScale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(16, Math.round(sw * outScale));
      const outH = Math.max(16, Math.round(sh * outScale));

      const offscreen = document.createElement('canvas');
      offscreen.width = outW;
      offscreen.height = outH;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
      const dataUrl = offscreen.toDataURL('image/png');

      await onStampImage({
        url: dataUrl,
        fallbackDataUrl: dataUrl,
        alt: crop
          ? `${sourceLabel.slice(0, 32)} (Snip)`
          : `${sourceLabel.slice(0, 32)} (Mirror)`,
        width: outW,
        height: outH,
      });
    } catch {
      pushToast({
        title: 'Gagal mengambil gambar dari Live Mirror Chrome',
        variant: 'error',
      });
    } finally {
      setCapturing(false);
    }
  };

  const getNormalizedStagePoint = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || mirrorState !== 'active') return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedStagePoint(e.clientX, e.clientY);
    setSnipBox({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || !snipBox) return;
    e.stopPropagation();
    const pt = getNormalizedStagePoint(e.clientX, e.clientY);
    setSnipBox((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || !snipBox) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const pt = getNormalizedStagePoint(e.clientX, e.clientY);
    const left = Math.min(snipBox.startX, pt.x);
    const top = Math.min(snipBox.startY, pt.y);
    const width = Math.abs(pt.x - snipBox.startX);
    const height = Math.abs(pt.y - snipBox.startY);
    setSnipBox(null);
    setSnipMode(false);

    const stage = stageRef.current;
    const video = videoRef.current;
    if (!stage || !video || width < 0.01 || height < 0.01) return;

    const rect = stage.getBoundingClientRect();
    const crop = mapOverlaySelectionToVideoCrop({
      boxWidth: rect.width,
      boxHeight: rect.height,
      videoWidth: video.videoWidth || resolution?.width || 0,
      videoHeight: video.videoHeight || resolution?.height || 0,
      selection: { left, top, width, height },
    });

    if (crop) {
      void captureRegionToCanvas(crop);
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

  return (
    <div
      data-testid="chrome-mirror-pane"
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-950"
    >
      {/* Top Live Mirror Control Strip (always reachable above bottom HUD/Minimap/Toasts) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            data-testid="chrome-mirror-status-badge"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              mirrorState === 'active'
                ? isFrozen
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Cast className="h-2.5 w-2.5" />
            {mirrorState === 'active'
              ? isFrozen
                ? 'FROZEN'
                : 'MIRROR LIVE'
              : 'SIAP MIRROR'}
          </span>
          {mirrorState === 'active' && (
            <span className="truncate text-[10px] text-slate-500 dark:text-slate-400">
              {sourceLabel}
              {resolution ? ` · ${resolution.width}×${resolution.height}` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {mirrorState === 'active' ? (
            <>
              <button
                type="button"
                data-testid="chrome-mirror-freeze-btn"
                onClick={handleToggleFreeze}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                  isFrozen
                    ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {isFrozen ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                {isFrozen ? 'Lanjut' : 'Freeze'}
              </button>

              {canEdit && (
                <>
                  <button
                    type="button"
                    data-testid="chrome-mirror-snip-btn"
                    onClick={() => {
                      setSnipMode((v) => !v);
                      setSnipBox(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                      snipMode
                        ? 'bg-violet-600 text-white shadow-xs'
                        : 'bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-500/20 dark:text-violet-300'
                    }`}
                  >
                    <Crop className="h-3 w-3" />
                    {snipMode ? 'Snip: ON' : 'Snip Area'}
                  </button>

                  <button
                    type="button"
                    data-testid="chrome-mirror-capture-btn"
                    disabled={capturing}
                    onClick={() => void captureRegionToCanvas()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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

              <button
                type="button"
                data-testid="chrome-mirror-switch-btn"
                onClick={() => void startMirror()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className="h-3 w-3" />
                Ganti Tab
              </button>

              <button
                type="button"
                data-testid="chrome-mirror-stop-btn"
                onClick={() => stopMirrorStream(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                Stop
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void startMirror()}
              disabled={mirrorState === 'starting'}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              <Monitor className="h-3 w-3" />
              Mulai Mirror Chrome
            </button>
          )}
        </div>
      </div>

      {/* Video Mirror Stage */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-950 select-none ${
          snipMode ? 'cursor-crosshair' : ''
        }`}
      >
        <video
          ref={videoRef}
          data-testid="chrome-mirror-video"
          autoPlay
          playsInline
          muted
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setResolution({ width: v.videoWidth, height: v.videoHeight });
            }
          }}
          className={`h-full w-full object-contain ${
            mirrorState === 'active' ? 'block' : 'hidden'
          }`}
        />

        {/* Active Snip Area Selection Box */}
        {snipMode && normalizedSnip && normalizedSnip.width > 0.005 && normalizedSnip.height > 0.005 && (
          <div
            data-testid="chrome-mirror-snip-rect"
            style={{
              left: `${normalizedSnip.left * 100}%`,
              top: `${normalizedSnip.top * 100}%`,
              width: `${normalizedSnip.width * 100}%`,
              height: `${normalizedSnip.height * 100}%`,
            }}
            className="pointer-events-none absolute z-30 border-2 border-dashed border-violet-400 bg-violet-400/15 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
          />
        )}

        {/* Active Mode Floating Hint Banner */}
        {mirrorState === 'active' && (snipMode || isFrozen) && (
          <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 rounded-full bg-slate-950/90 px-3 py-1 text-[10px] font-semibold text-white shadow-lg ring-1 ring-white/15 backdrop-blur-xs">
            {snipMode
              ? 'Tarik kotak di area tab Chrome mana pun untuk Snip -> langsung masuk Kanvas (Esc batal)'
              : 'Frame dijeda (Freeze) — siap Snip Area berulang kali dengan tenang'}
          </div>
        )}

        {/* Idle / Starting / Error Onboarding State */}
        {mirrorState !== 'active' && (
          <div
            data-testid="chrome-mirror-empty"
            className="flex h-full w-full flex-col items-center justify-center gap-3.5 p-6 text-center text-slate-200"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-sky-500/20 text-violet-300 ring-1 ring-violet-400/30">
              {mirrorState === 'starting' ? (
                <Loader2 className="h-6 w-6 animate-spin text-violet-300" />
              ) : (
                <Cast className="h-6 w-6" />
              )}
            </div>

            <div className="max-w-md space-y-1">
              <h4 className="text-sm font-bold text-white">
                Live Mirror Tab &amp; Jendela Chrome Asli (60 FPS)
              </h4>
              <p className="text-xs text-slate-400">
                Tampilkan tab Chrome aslimu (yang sudah login aman ke <strong>Gmail, Instagram, Pinterest, YouTube, atau AI Tools</strong>) langsung di dalam kanvas OpenBoard Studio.
              </p>
            </div>

            {errorMsg && (
              <div className="max-w-md rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              data-testid="chrome-mirror-start-btn"
              disabled={mirrorState === 'starting'}
              onClick={() => void startMirror()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-950/50 transition-all hover:from-violet-500 hover:to-sky-500 disabled:opacity-60"
            >
              <Monitor className="h-4 w-4" />
              {mirrorState === 'starting'
                ? 'Menunggu pilihan tab/jendela...'
                : 'Pilih Tab / Jendela Chrome Asli'}
            </button>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1 text-emerald-300/90">
                <ShieldCheck className="h-3.5 w-3.5" />
                100% Aman untuk Login Gmail
              </span>
              <span>•</span>
              <span>Klik &amp; scroll tetap di tab Chrome asli</span>
              <span>•</span>
              <span>Snip Area &amp; Capture langsung ke kanvas</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
