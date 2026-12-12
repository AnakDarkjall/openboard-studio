import {
  Check,
  Eraser,
  ImagePlus,
  Sparkles,
  Sticker,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  useCustomStickerStore,
  type CustomStickerRecord,
} from '../../store/customStickerStore';
import { useToastStore } from '../../store/toastStore';
import {
  renderCustomStickerDataUrl,
  type StickerCutoutShape,
} from '../../utils/stickerProcessor';

interface CustomStickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreatedAndStamp: (sticker: CustomStickerRecord) => void;
}

const SHAPES: Array<{ id: StickerCutoutShape; label: string }> = [
  { id: 'original', label: 'Asli' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Lingkaran' },
  { id: 'badge', label: 'Badge' },
];

export const CustomStickerModal: React.FC<CustomStickerModalProps> = ({
  isOpen,
  onClose,
  onCreatedAndStamp,
}) => {
  const addCustomSticker = useCustomStickerStore((s) => s.addCustomSticker);
  const pushToast = useToastStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const [sourceName, setSourceName] = useState('');
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [isAnimatedGif, setIsAnimatedGif] = useState(false);

  const [shape, setShape] = useState<StickerCutoutShape>('original');
  const [removeBackground, setRemoveBackground] = useState(false);
  const [bgTolerance, setBgTolerance] = useState(36);
  const [whiteBorder, setWhiteBorder] = useState(true);
  const [borderWidth, setBorderWidth] = useState(11);
  const [caption, setCaption] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewDims, setPreviewDims] = useState({ width: 180, height: 180 });
  const [isDragOver, setIsDragOver] = useState(false);

  // Escape closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Re-render custom sticker preview whenever controls change
  useEffect(() => {
    if (!sourceDataUrl) {
      setPreviewUrl(null);
      return;
    }
    if (isAnimatedGif) {
      // Keep original animated GIF intact so animation plays live!
      setPreviewUrl(sourceDataUrl);
      setPreviewDims({ width: 180, height: 180 });
      return;
    }

    const img = loadedImageRef.current;
    if (img && img.complete && (img.naturalWidth > 0 || img.width > 0)) {
      const rendered = renderCustomStickerDataUrl(img, {
        shape,
        removeBackground,
        bgTolerance,
        whiteBorder,
        borderWidth,
        caption,
      });
      setPreviewUrl(rendered.dataUrl);
      setPreviewDims({ width: rendered.width, height: rendered.height });
    }
  }, [
    sourceDataUrl,
    isAnimatedGif,
    shape,
    removeBackground,
    bgTolerance,
    whiteBorder,
    borderWidth,
    caption,
  ]);

  if (!isOpen) return null;

  const loadSelectedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: 'Pilih file gambar (PNG, JPG, WebP, GIF, atau SVG)',
        variant: 'error',
      });
      return;
    }
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    setSourceName(baseName || 'My Sticker');
    const animated = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
    setIsAnimatedGif(animated);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;

      if (animated) {
        setSourceDataUrl(dataUrl);
        setPreviewUrl(dataUrl);
        return;
      }

      const img = new window.Image();
      img.onload = () => {
        loadedImageRef.current = img;
        setSourceDataUrl(dataUrl);
        const rendered = renderCustomStickerDataUrl(img, {
          shape,
          removeBackground,
          bgTolerance,
          whiteBorder,
          borderWidth,
          caption,
        });
        setPreviewUrl(rendered.dataUrl);
        setPreviewDims({ width: rendered.width, height: rendered.height });
      };
      img.onerror = () => {
        // Fallback in test/jsdom environments where Image.onload may not decode
        setSourceDataUrl(dataUrl);
        setPreviewUrl(dataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const resetAndClose = () => {
    setSourceName('');
    setSourceDataUrl(null);
    setPreviewUrl(null);
    setCaption('');
    setIsAnimatedGif(false);
    loadedImageRef.current = null;
    onClose();
  };

  const handleSave = (stampImmediately: boolean) => {
    const finalUrl = previewUrl ?? sourceDataUrl;
    if (!finalUrl) return;
    const saved = addCustomSticker({
      name: sourceName.trim() || caption.trim() || 'My Sticker',
      dataUrl: finalUrl,
      width: previewDims.width,
      height: previewDims.height,
      isAnimated: isAnimatedGif,
    });
    if (stampImmediately) {
      onCreatedAndStamp(saved);
    } else {
      pushToast({
        title: `Stiker "${saved.name}" disimpan ke My Stickers`,
        variant: 'success',
      });
    }
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Custom Sticker Maker"
        data-testid="custom-sticker-modal"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white">
              <Sticker className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Buat Sticker Sendiri
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ubah gambar apa saja jadi stiker die-cut siap tempel
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close sticker maker"
            onClick={resetAndClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {/* Left: Dropzone & Live Transparent Checkerboard Preview */}
          <div className="flex flex-col gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              data-testid="custom-sticker-file-input"
              aria-label="Upload image for custom sticker"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) loadSelectedFile(f);
              }}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const f = e.dataTransfer.files[0];
                if (f) loadSelectedFile(f);
              }}
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              }}
              className={`relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-slate-50 transition-colors dark:bg-slate-800 ${
                isDragOver
                  ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                  : 'border-slate-300 dark:border-slate-600'
              }`}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Custom sticker preview"
                  data-testid="custom-sticker-preview-img"
                  className="max-h-[90%] max-w-[90%] object-contain"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center gap-2 rounded-xl bg-white/90 px-4 py-4 text-center shadow-sm hover:bg-white dark:bg-slate-900/90"
                >
                  <ImagePlus className="h-7 w-7 text-indigo-600" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Pilih / Drag Gambar
                  </span>
                  <span className="text-[10px] text-slate-400">
                    PNG, JPG, WebP, GIF, SVG
                  </span>
                </button>
              )}
            </div>

            {previewUrl && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-lg border border-slate-200 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Ganti Gambar Lain
              </button>
            )}
          </div>

          {/* Right: Sticker Style Controls */}
          <div className="space-y-3 text-xs">
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                Nama Stiker
              </span>
              <input
                type="text"
                aria-label="Custom sticker name"
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Mis. Kucing Kaget / Logo Tim"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>

            {isAnimatedGif ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                <strong>Animated GIF terdeteksi!</strong> Animasi asli GIF akan
                dipertahankan penuh agar bergerak mulus di kanvas.
              </div>
            ) : (
              <>
                {/* Cutout Shape */}
                <div>
                  <span className="mb-1 block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    Bentuk Potongan
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {SHAPES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setShape(s.id)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          shape === s.id
                            ? 'border-indigo-500 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Magic Background Removal */}
                <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <Eraser className="h-3.5 w-3.5 text-fuchsia-500" />
                      Hapus Background Polos
                    </span>
                    <input
                      type="checkbox"
                      aria-label="Magic remove solid background"
                      checked={removeBackground}
                      onChange={(e) => setRemoveBackground(e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-600"
                    />
                  </label>
                  {removeBackground && (
                    <label className="block">
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Toleransi warna</span>
                        <span className="font-mono-num">{bgTolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={85}
                        value={bgTolerance}
                        onChange={(e) => setBgTolerance(Number(e.target.value))}
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                  )}
                </div>

                {/* White Die-Cut Border */}
                <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                      Border Putih Stiker
                    </span>
                    <input
                      type="checkbox"
                      aria-label="Enable white die-cut sticker border"
                      checked={whiteBorder}
                      onChange={(e) => setWhiteBorder(e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-600"
                    />
                  </label>
                  {whiteBorder && (
                    <label className="block">
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>Ketebalan</span>
                        <span className="font-mono-num">{borderWidth} px</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={18}
                        value={borderWidth}
                        onChange={(e) => setBorderWidth(Number(e.target.value))}
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                  )}
                </div>

                {/* Optional Sticker Caption */}
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    Teks Stiker (Opsional)
                  </span>
                  <input
                    type="text"
                    aria-label="Optional sticker caption"
                    maxLength={22}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder="Mis. MANTAP! / LGTM"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/80">
          <button
            type="button"
            disabled={!previewUrl}
            onClick={() => handleSave(false)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Simpan ke My Stickers
          </button>
          <button
            type="button"
            data-testid="save-and-stamp-sticker-btn"
            disabled={!previewUrl}
            onClick={() => handleSave(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
            Simpan &amp; Tempel
          </button>
        </div>
      </div>
    </div>
  );
};
