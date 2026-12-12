import type { VideoObject, ViewportState } from '@openboard/shared';
import {
  BookmarkPlus,
  Camera,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useToastStore } from '../../../store/toastStore';
import { createImageObjectFromUrl } from '../../../utils/imageUpload';
import { createObjectId } from '../../../utils/templateObjects';
import {
  formatVideoTimestamp,
  isLocalVideoFile,
  parseVideoSourceUrl,
  uploadLocalVideoFile,
} from '../../../utils/videoUpload';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface VideoFormatWidgetProps {
  object: VideoObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.5, 2] as const;

export const VideoFormatWidget: React.FC<VideoFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const boardId = useCanvasStore((s) => s.boardId);
  const pushToast = useToastStore((s) => s.pushToast);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotOffsetRef = useRef(0);

  const [urlDraft, setUrlDraft] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const loop = object.loop ?? true;
  const muted = object.muted ?? false;
  const playbackRate = object.playbackRate ?? 1;
  const bookmarks = object.bookmarks ?? [];

  const parsedSource = object.src ? parseVideoSourceUrl(object.src) : null;
  const isEmbed =
    parsedSource?.sourceKind === 'youtube' ||
    parsedSource?.sourceKind === 'vimeo';

  const handleFileUpload = async (file: File) => {
    if (!canEdit) return;
    if (!isLocalVideoFile(file)) {
      pushToast({
        title: 'Format video belum didukung',
        description: 'Gunakan file .mp4, .webm, .mov, atau .ogv.',
        variant: 'error',
      });
      return;
    }
    setUploading(true);
    try {
      const { src, title } = await uploadLocalVideoFile(file, boardId);
      updateObject(
        object.id,
        {
          src,
          sourceKind: 'file',
          title:
            object.title === 'Video Reference' || !object.src
              ? title
              : object.title,
        },
        { recordHistory: true }
      );
      pushToast({
        title: `Video "${title}" dimuat ke kanvas`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal memuat file video',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleLoadUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const parsed = parseVideoSourceUrl(urlDraft);
    if (!parsed) {
      pushToast({
        title: 'URL video tidak valid',
        description: 'Tempel link YouTube, Vimeo, atau tautan langsung .mp4/.webm.',
        variant: 'error',
      });
      return;
    }
    updateObject(
      object.id,
      {
        src: parsed.src,
        sourceKind: parsed.sourceKind,
        title:
          object.title === 'Video Reference' && parsed.suggestedTitle
            ? parsed.suggestedTitle
            : object.title,
      },
      { recordHistory: true }
    );
    setUrlDraft('');
    pushToast({
      title: 'Link video berhasil dimuat',
      variant: 'success',
    });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const stepFrame = (deltaFrames: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    const nextTime = Math.max(
      0,
      Math.min(v.duration || 0, v.currentTime + deltaFrames / 30)
    );
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const cyclePlaybackRate = () => {
    const idx = SPEED_OPTIONS.indexOf(
      playbackRate as (typeof SPEED_OPTIONS)[number]
    );
    const nextRate = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length] ?? 1;
    if (videoRef.current) {
      videoRef.current.playbackRate = nextRate;
    }
    updateObject(
      object.id,
      { playbackRate: nextRate },
      { recordHistory: false }
    );
  };

  const handleCaptureFrame = async () => {
    const v = videoRef.current;
    if (!v || !canEdit) return;
    const vw = v.videoWidth || 0;
    const vh = v.videoHeight || 0;
    if (vw <= 0 || vh <= 0) {
      pushToast({
        title: 'Tunggu frame video tampil dulu sebelum mengambil snapshot',
        variant: 'info',
      });
      return;
    }
    setCapturingFrame(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = vw;
      canvas.height = vh;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');
      ctx.drawImage(v, 0, 0, vw, vh);
      const dataUrl = canvas.toDataURL('image/png');

      const slot = snapshotOffsetRef.current % 6;
      snapshotOffsetRef.current += 1;
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      const stampLabel = `${object.title} @ ${formatVideoTimestamp(v.currentTime)}`;

      const imgObj = await createImageObjectFromUrl({
        url: dataUrl,
        fallbackDataUrl: dataUrl,
        alt: stampLabel,
        fallbackWidth: vw,
        fallbackHeight: vh,
        worldCenter: {
          x: Math.round(object.x + object.width + 190 + col * 240),
          y: Math.round(object.y + 130 + row * 200),
        },
        boardId: boardId ?? undefined,
      });
      addObject(imgObj);
      pushToast({
        title: `Frame ${formatVideoTimestamp(v.currentTime)} ditempel ke kanvas!`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal menangkap frame video',
        description:
          'Beberapa video lintas-domain dibatasi CORS oleh server asalnya. Untuk hasil terbaik, unggah file .mp4/.webm lokal.',
        variant: 'error',
      });
    } finally {
      setCapturingFrame(false);
    }
  };

  const handleAddTimestampMark = () => {
    if (!canEdit) return;
    const t = videoRef.current?.currentTime ?? currentTime;
    const label = `Cut ${formatVideoTimestamp(t)}`;
    const next = [
      ...bookmarks,
      { id: createObjectId('vmk'), timeSec: Math.round(t * 10) / 10, label },
    ].slice(-12);
    updateObject(object.id, { bookmarks: next }, { recordHistory: true });
    pushToast({
      title: `Momen ${formatVideoTimestamp(t)} ditandai`,
      variant: 'success',
    });
  };

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      accentColor="#f43f5e"
      minWidth={360}
      minHeight={260}
      icon={<Film className="h-3.5 w-3.5 text-rose-500" />}
      badge={
        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
          VIDEO REF
        </span>
      }
      headerActions={
        <div className="flex items-center gap-0.5">
          {canEdit && (
            <button
              type="button"
              data-testid="video-upload-replace-btn"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              title="Unggah / ganti file video lokal (.mp4 / .webm / .mov)"
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700"
            >
              <Upload className="h-3 w-3" />
            </button>
          )}
          {object.src && /^https?:\/\//i.test(object.src) && (
            <a
              href={object.src}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Buka link video asli"
              className="inline-flex h-6 items-center rounded-md px-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-700"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      }
    >
      <div
        data-testid="video-widget-body"
        onWheel={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(true);
          }
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          setIsDragOver(false);
          const file = Array.from(e.dataTransfer.files).find(isLocalVideoFile);
          if (file) {
            e.preventDefault();
            e.stopPropagation();
            void handleFileUpload(file);
          }
        }}
        className={`relative flex h-full flex-col bg-slate-950 text-slate-100 ${
          isDragOver ? 'ring-2 ring-rose-500 ring-inset' : ''
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.ogv"
          aria-label="Upload reference video file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleFileUpload(f);
          }}
        />

        {!object.src ? (
          /* Empty / Upload or Paste Video URL State */
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
              {uploading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Film className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-100">
                Drop Video Referensi (.mp4 / .webm / .mov)
              </p>
              <p className="text-[11px] text-slate-400">
                Putar, loop, step per frame, tandai momen, &amp; 1-klik ambil frame ke kanvas!
              </p>
            </div>
            {canEdit && (
              <>
                <button
                  type="button"
                  data-testid="video-choose-file-btn"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-500 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Pilih File Video Lokal
                </button>
                <form
                  onSubmit={handleLoadUrl}
                  className="flex w-full max-w-sm items-center gap-1.5 pt-1"
                >
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      data-testid="video-url-input"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="Atau tempel link YouTube / Vimeo / .mp4..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 py-1.5 pr-2.5 pl-8 text-[11px] text-slate-100 outline-none focus:border-rose-500"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="video-url-load-btn"
                    className="rounded-xl bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
                  >
                    Muat
                  </button>
                </form>
              </>
            )}
          </div>
        ) : isEmbed && parsedSource?.embedUrl ? (
          /* YouTube / Vimeo Embed Stage */
          <div className="relative min-h-0 flex-1 bg-black">
            <iframe
              src={parsedSource.embedUrl}
              title={object.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        ) : (
          /* Native HTML5 Video Reference Player + Pro Frame Capture Controls */
          <>
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
              <video
                ref={videoRef}
                data-testid="video-player-element"
                src={object.src}
                poster={object.posterUrl}
                loop={loop}
                muted={muted}
                playsInline
                crossOrigin="anonymous"
                onClick={togglePlay}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  setDuration(v.duration || 0);
                  v.playbackRate = playbackRate;
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="h-full w-full cursor-pointer object-contain"
              />
            </div>

            {/* Pro Video Reference Control Bar */}
            <div className="shrink-0 space-y-1.5 border-t border-slate-800 bg-slate-900/95 px-2.5 py-2">
              {/* Scrubber */}
              <div className="flex items-center gap-2">
                <span className="font-mono-num w-9 text-[10px] text-slate-300">
                  {formatVideoTimestamp(currentTime)}
                </span>
                <input
                  type="range"
                  aria-label="Video timeline"
                  min={0}
                  max={Math.max(0.1, duration)}
                  step={0.05}
                  value={Math.min(currentTime, duration || 0)}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCurrentTime(next);
                    if (videoRef.current) videoRef.current.currentTime = next;
                  }}
                  className="h-1 flex-1 cursor-pointer accent-rose-500"
                />
                <span className="font-mono-num w-9 text-right text-[10px] text-slate-400">
                  {formatVideoTimestamp(duration)}
                </span>
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="video-play-toggle-btn"
                    onClick={togglePlay}
                    title={isPlaying ? 'Pause' : 'Play'}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-rose-600 text-white hover:bg-rose-500"
                  >
                    {isPlaying ? (
                      <Pause className="h-3 w-3" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFrame(-1)}
                    title="Mundur 1 frame"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
                  >
                    <SkipBack className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFrame(1)}
                    title="Maju 1 frame"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
                  >
                    <SkipForward className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateObject(
                        object.id,
                        { loop: !loop },
                        { recordHistory: false }
                      )
                    }
                    title={loop ? 'Loop AKTIF' : 'Loop MATI'}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
                      loop
                        ? 'bg-rose-500/25 text-rose-300'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Repeat className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateObject(
                        object.id,
                        { muted: !muted },
                        { recordHistory: false }
                      )
                    }
                    title={muted ? 'Unmute' : 'Mute'}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
                  >
                    {muted ? (
                      <VolumeX className="h-3 w-3 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={cyclePlaybackRate}
                    title="Kecepatan putar"
                    className="font-mono-num rounded-lg bg-slate-800 px-1.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
                  >
                    {playbackRate}×
                  </button>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="video-add-bookmark-btn"
                      onClick={handleAddTimestampMark}
                      title="Tandai detik ini sebagai bookmark momen"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <BookmarkPlus className="h-3 w-3 text-amber-400" />
                      Momen
                    </button>
                    <button
                      type="button"
                      data-testid="video-capture-frame-btn"
                      disabled={capturingFrame}
                      onClick={() => void handleCaptureFrame()}
                      title="Tangkap frame video saat ini menjadi gambar di kanvas"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {capturingFrame ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Camera className="h-3 w-3" />
                      )}
                      Ambil Frame
                    </button>
                  </div>
                )}
              </div>

              {/* Timestamp Bookmarks Strip */}
              {bookmarks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {bookmarks.map((bm) => (
                    <span
                      key={bm.id}
                      className="group inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-amber-300"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (videoRef.current) {
                            videoRef.current.currentTime = bm.timeSec;
                            setCurrentTime(bm.timeSec);
                          }
                        }}
                        className="font-mono-num hover:underline"
                      >
                        {bm.label}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={`Remove mark ${bm.label}`}
                          onClick={() =>
                            updateObject(
                              object.id,
                              {
                                bookmarks: bookmarks.filter((x) => x.id !== bm.id),
                              },
                              { recordHistory: true }
                            )
                          }
                          className="text-slate-500 hover:text-rose-400"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </FormatWidgetFrame>
  );
};
