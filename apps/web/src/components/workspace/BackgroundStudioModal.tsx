import {
  DEFAULT_CANVAS_BACKGROUND,
  type BackgroundFitMode,
  type BackgroundFocalPoint,
  type BackgroundVeilMode,
  type CanvasBackgroundConfig,
  type GridStyle,
} from '@openboard/shared';
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import {
  BACKGROUND_PRESETS,
  processCustomBackgroundPhoto,
  validateBackgroundFile,
} from '../../utils/backgroundProcessor';

interface BackgroundStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  boardId: string;
}

type StudioTab = 'photo' | 'presets' | 'solid';

const SOLID_SWATCHES = [
  { name: 'Soft Paper', hex: '#f8fafc' },
  { name: 'Warm Ivory', hex: '#faf7f0' },
  { name: 'Sky Wash', hex: '#f0f9ff' },
  { name: 'Mint Mist', hex: '#f0fdf4' },
  { name: 'Lavender', hex: '#f5f3ff' },
  { name: 'Blush', hex: '#fff1f2' },
  { name: 'Sand', hex: '#f5efe6' },
  { name: 'Slate Dark', hex: '#0f172a' },
  { name: 'Navy Blueprint', hex: '#0c2340' },
  { name: 'Chalk Green', hex: '#1b342d' },
];

const FIT_MODES: {
  id: BackgroundFitMode;
  label: string;
  desc: string;
}[] = [
  {
    id: 'smart-cover',
    label: 'Smart Cover',
    desc: 'Isi penuh proporsional tanpa melar',
  },
  {
    id: 'ambient-contain',
    label: 'Ambient Contain',
    desc: 'Foto utuh + sisi blur otomatis (ideal Portrait)',
  },
  {
    id: 'soft-frame',
    label: 'Soft Frame',
    desc: 'Poster berbingkai rapi dengan warna harmonis',
  },
  {
    id: 'mirror-tile',
    label: 'Mirror Tile',
    desc: 'Pola berulang cermin 2×2 tanpa garis sambung',
  },
];

const GRID_OPTIONS: { id: GridStyle; label: string }[] = [
  { id: 'dots', label: 'Dots' },
  { id: 'lines', label: 'Lines' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'cross', label: 'Cross' },
  { id: 'none', label: 'None' },
];

export const BackgroundStudioModal: React.FC<BackgroundStudioModalProps> = ({
  isOpen,
  onClose,
  boardId,
}) => {
  const settings = useCanvasStore((s) => s.settings);
  const updateSettings = useCanvasStore((s) => s.updateSettings);
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const pushToast = useToastStore((s) => s.pushToast);

  const currentBg: CanvasBackgroundConfig =
    settings.customBackground ?? DEFAULT_CANVAS_BACKGROUND;

  const [activeTab, setActiveTab] = useState<StudioTab>(
    currentBg.kind === 'image'
      ? 'photo'
      : currentBg.kind === 'solid'
        ? 'solid'
        : 'photo'
  );
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const updateBackground = (patch: Partial<CanvasBackgroundConfig>) => {
    const next: CanvasBackgroundConfig = {
      ...DEFAULT_CANVAS_BACKGROUND,
      ...currentBg,
      ...patch,
    };
    updateSettings({ customBackground: next });
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const check = validateBackgroundFile(file);
    if (!check.ok) {
      setUploadError(check.error);
      return;
    }

    setProcessing(true);
    try {
      const processed = await processCustomBackgroundPhoto(file, { boardId });
      updateSettings({ customBackground: processed });
      setActiveTab('photo');
      pushToast({
        title: 'Custom background diterapkan dengan Auto-Safe Rules',
        variant: 'success',
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal memproses foto latar belakang.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleReset = () => {
    updateSettings({
      customBackground: { ...DEFAULT_CANVAS_BACKGROUND, kind: 'surface' },
      gridStyle: 'dots',
    });
    setUploadError(null);
    pushToast({
      title: 'Background dikembalikan ke default',
      variant: 'info',
    });
  };

  const applyAutoSafePolish = () => {
    if (currentBg.kind !== 'image') return;
    const meta = currentBg.imageMeta;
    const isBusy = (meta?.busynessScore ?? 40) >= 46;
    updateBackground({
      blurPx: isBusy ? 5 : 4,
      veilOpacity: isBusy ? 0.62 : 0.52,
      veilMode: 'auto',
      saturation: isBusy ? 65 : 75,
      opacity: 0.92,
      fitMode: meta?.orientation === 'portrait' ? 'ambient-contain' : 'smart-cover',
    });
  };

  const previewVeilColor =
    currentBg.veilMode === 'none'
      ? 'transparent'
      : currentBg.veilMode === 'dark' ||
          (currentBg.veilMode === 'auto' && isDark)
        ? `rgba(11, 17, 32, ${currentBg.veilOpacity ?? 0.52})`
        : `rgba(248, 250, 252, ${currentBg.veilOpacity ?? 0.52})`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Canvas Background Studio"
      data-testid="background-studio-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Canvas Background Studio
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Auto-Safe Rules
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Upload foto acak dengan aturan proporsi &amp; kontras otomatis, atau pilih tema/pola kanvas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Background Studio"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-2 dark:border-slate-800">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'photo', label: 'Foto Custom (Smart)', icon: Upload },
                { id: 'presets', label: 'Tema & Tekstur', icon: Sparkles },
                { id: 'solid', label: 'Warna Solid', icon: Palette },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`bg-tab-${id}`}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === id
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleReset}
            data-testid="bg-reset-btn"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Default
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* TAB 1: CUSTOM PHOTO WITH SMART RULES */}
          {activeTab === 'photo' && (
            <div className="space-y-4">
              {/* Format & Smart Rules Info Banner */}
              <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/60 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <div className="space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                      Aturan Format &amp; Penyesuaian Otomatis (Supaya Foto Acak Tidak Aneh):
                    </p>
                    <ul className="grid gap-0.5 text-slate-600 sm:grid-cols-2 dark:text-slate-300">
                      <li>• <strong>Format:</strong> JPG, PNG, WebP (maks. 10 MB, auto-HD ≤1600px)</li>
                      <li>• <strong>Ideal:</strong> Landscape 16:9 (≥1280×720px)</li>
                      <li>• <strong>Foto Portrait:</strong> Auto pakai <em>Ambient Contain</em> (tidak terpotong)</li>
                      <li>• <strong>Foto Ramai:</strong> Auto aktif <em>Blur</em> + <em>Readability Veil</em> agar tulisan jelas</li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* Upload Dropzone + Live Whiteboard Readability Preview */}
              <div className="grid gap-4 md:grid-cols-2">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    void handleFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/15'
                      : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800/40'
                  }`}
                >
                  <Upload className="h-7 w-7 text-indigo-500" />
                  <p className="mt-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {processing
                      ? 'Menganalisis warna, rasio & kontras foto...'
                      : 'Tarik & lepas foto ke sini, atau pilih dari komputer'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    JPG / PNG / WebP · Maks 10 MB
                  </p>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {currentBg.kind === 'image' ? 'Ganti Foto' : 'Pilih Foto Background'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    data-testid="bg-photo-file-input"
                    aria-label="Upload custom background photo"
                    onChange={(e) => {
                      void handleFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  {uploadError && (
                    <div
                      role="alert"
                      data-testid="bg-upload-error"
                      className="mt-3 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-left text-[11px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                  )}
                </div>

                {/* Live Readability Preview Box */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Live Preview Keterbacaan Papan
                    </span>
                    {currentBg.kind === 'image' && (
                      <button
                        type="button"
                        onClick={applyAutoSafePolish}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        <Wand2 className="h-3 w-3" />
                        Auto-Safe Polish
                      </button>
                    )}
                  </div>
                  <div
                    data-testid="bg-live-preview"
                    className="relative h-40 w-full overflow-hidden rounded-2xl border border-slate-200 shadow-inner dark:border-slate-700"
                    style={{
                      backgroundColor: currentBg.color || '#f8fafc',
                    }}
                  >
                    {currentBg.kind === 'image' && currentBg.imageSrc ? (
                      <>
                        {currentBg.fitMode === 'ambient-contain' ? (
                          <>
                            <img
                              src={currentBg.imageSrc}
                              alt=""
                              className="absolute inset-0 h-full w-full scale-110 object-cover blur-md"
                              style={{ opacity: (currentBg.opacity ?? 0.9) * 0.75 }}
                            />
                            <div className="absolute inset-0 flex items-center justify-center p-2">
                              <img
                                src={currentBg.imageSrc}
                                alt="Preview background"
                                className="max-h-full max-w-full rounded-lg object-contain shadow-md"
                                style={{
                                  filter: `blur(${currentBg.blurPx ?? 4}px) saturate(${currentBg.saturation ?? 75}%)`,
                                  opacity: currentBg.opacity ?? 0.9,
                                }}
                              />
                            </div>
                          </>
                        ) : currentBg.fitMode === 'mirror-tile' ? (
                          <div
                            className="absolute inset-0"
                            style={{
                              backgroundImage: `url("${currentBg.mirrorTileSrc || currentBg.imageSrc}")`,
                              backgroundRepeat: 'repeat',
                              backgroundSize: `${Math.round(90 * (currentBg.tileScale ?? 1))}px auto`,
                              filter: `blur(${currentBg.blurPx ?? 4}px) saturate(${currentBg.saturation ?? 75}%)`,
                              opacity: currentBg.opacity ?? 0.9,
                            }}
                          />
                        ) : (
                          <img
                            src={currentBg.imageSrc}
                            alt="Preview background"
                            className={`h-full w-full ${
                              currentBg.fitMode === 'soft-frame'
                                ? 'object-contain p-3'
                                : 'object-cover'
                            }`}
                            style={{
                              objectPosition:
                                currentBg.focalPoint === 'top'
                                  ? 'center 18%'
                                  : currentBg.focalPoint === 'bottom'
                                    ? 'center 82%'
                                    : 'center center',
                              filter: `blur(${currentBg.blurPx ?? 4}px) saturate(${currentBg.saturation ?? 75}%)`,
                              opacity: currentBg.opacity ?? 0.9,
                            }}
                          />
                        )}
                        <div
                          className="absolute inset-0"
                          style={{ backgroundColor: previewVeilColor }}
                        />
                        {/* Sample Mini Sticky Note + Text to test contrast live against uploaded photo */}
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-3 p-3">
                          <div className="rounded-lg bg-amber-200 px-2.5 py-2 text-[10px] font-semibold text-amber-950 shadow-md">
                            Sticky Note
                          </div>
                          <div
                            className={`rounded-md px-2 py-1 text-xs font-bold ${
                              currentBg.veilMode === 'dark' ||
                              (currentBg.veilMode === 'auto' && isDark)
                                ? 'text-white'
                                : 'text-slate-900'
                            }`}
                          >
                            Judul Teks Jelas
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-slate-100/70 px-4 text-center dark:bg-slate-800/60">
                        <ImageIcon className="h-5 w-5 text-slate-300 dark:text-slate-600" />
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Belum ada foto custom
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          Upload foto di sebelah kiri untuk melihat preview keterbacaan teks &amp; sticky note
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metadata & Smart Warnings */}
                  {currentBg.kind === 'image' && currentBg.imageMeta && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {currentBg.imageMeta.originalWidth}×{currentBg.imageMeta.originalHeight}px
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {currentBg.imageMeta.orientation}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-slate-300"
                            style={{ backgroundColor: currentBg.imageMeta.dominantColor }}
                          />
                          Dominan
                        </span>
                      </div>
                      {currentBg.imageMeta.warnings.map((w, idx) => (
                        <p
                          key={idx}
                          className="rounded-lg bg-amber-50 px-2.5 py-1 text-[10px] leading-4 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                        >
                          💡 {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Smart Fit Mode & Polish Controls (enabled whenever photo uploaded) */}
              {currentBg.kind === 'image' && currentBg.imageSrc && (
                <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <span className="mb-2 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Mode Penyesuaian Foto (Smart Fit)
                    </span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {FIT_MODES.map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          data-testid={`bg-fit-${mode.id}`}
                          onClick={() => updateBackground({ fitMode: mode.id })}
                          className={`rounded-xl border p-2.5 text-left transition-all ${
                            currentBg.fitMode === mode.id
                              ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500/40 dark:bg-indigo-500/20'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
                          }`}
                        >
                          <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                            {mode.label}
                          </div>
                          <div className="mt-0.5 text-[10px] leading-3.5 text-slate-500 dark:text-slate-400">
                            {mode.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Focal Point for Smart Cover */}
                  {currentBg.fitMode === 'smart-cover' && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Titik Fokus Crop (Focal Point)
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
                        {(
                          [
                            { id: 'top', label: 'Atas' },
                            { id: 'center', label: 'Tengah' },
                            { id: 'bottom', label: 'Bawah' },
                          ] as { id: BackgroundFocalPoint; label: string }[]
                        ).map((fp) => (
                          <button
                            key={fp.id}
                            type="button"
                            onClick={() => updateBackground({ focalPoint: fp.id })}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                              currentBg.focalPoint === fp.id
                                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {fp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sliders Grid */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">
                          Soft Blur (Haluskan detail ramai)
                        </span>
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                          {currentBg.blurPx} px
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Background blur"
                        min={0}
                        max={20}
                        step={1}
                        value={currentBg.blurPx}
                        onChange={(e) =>
                          updateBackground({ blurPx: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">
                          Peredam Kontras (Readability Veil)
                        </span>
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                          {Math.round(currentBg.veilOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Background readability veil"
                        min={0}
                        max={85}
                        step={5}
                        value={Math.round(currentBg.veilOpacity * 100)}
                        onChange={(e) =>
                          updateBackground({
                            veilOpacity: Number(e.target.value) / 100,
                          })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">
                          Saturasi Warna (0% = Monokrom)
                        </span>
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                          {currentBg.saturation}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Background saturation"
                        min={0}
                        max={120}
                        step={5}
                        value={currentBg.saturation}
                        onChange={(e) =>
                          updateBackground({ saturation: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">
                          Opacity Latar
                        </span>
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                          {Math.round(currentBg.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Background opacity"
                        min={15}
                        max={100}
                        step={5}
                        value={Math.round(currentBg.opacity * 100)}
                        onChange={(e) =>
                          updateBackground({
                            opacity: Number(e.target.value) / 100,
                          })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                  </div>

                  {/* Veil Tint & Mirror Tile Scale */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Warna Veil:
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
                        {(
                          [
                            { id: 'auto', label: 'Auto' },
                            { id: 'light', label: 'Terang' },
                            { id: 'dark', label: 'Gelap' },
                            { id: 'none', label: 'Off' },
                          ] as { id: BackgroundVeilMode; label: string }[]
                        ).map((vm) => (
                          <button
                            key={vm.id}
                            type="button"
                            onClick={() => updateBackground({ veilMode: vm.id })}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              currentBg.veilMode === vm.id
                                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {vm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {currentBg.fitMode === 'mirror-tile' && (
                      <label className="flex items-center gap-2 text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300">
                          Skala Pola:
                        </span>
                        <input
                          type="range"
                          aria-label="Mirror tile scale"
                          min={50}
                          max={180}
                          step={10}
                          value={Math.round((currentBg.tileScale ?? 1) * 100)}
                          onChange={(e) =>
                            updateBackground({
                              tileScale: Number(e.target.value) / 100,
                            })
                          }
                          className="h-1.5 w-24 accent-indigo-600"
                        />
                        <span className="font-mono-num w-9 font-semibold text-slate-700 dark:text-slate-200">
                          {Math.round((currentBg.tileScale ?? 1) * 100)}%
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CURATED PRESETS & SEAMLESS TEXTURES */}
          {activeTab === 'presets' && (
            <div className="space-y-4">
              {(['gradient', 'texture'] as const).map((cat) => (
                <div key={cat}>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    {cat === 'gradient'
                      ? 'Tema Gradasi Lembut'
                      : 'Tekstur Papan Seamless (Tanpa Sambungan)'}
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {BACKGROUND_PRESETS.filter((p) => p.category === cat).map(
                      (preset) => {
                        const selected =
                          currentBg.kind === 'preset' &&
                          currentBg.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`bg-preset-${preset.id}`}
                            onClick={() => {
                              updateSettings({
                                customBackground: {
                                  ...DEFAULT_CANVAS_BACKGROUND,
                                  kind: 'preset',
                                  presetId: preset.id,
                                  color: preset.baseColor,
                                  gradient: preset.backgroundCss,
                                  opacity: 1,
                                },
                                gridStyle: preset.recommendedGrid,
                              });
                            }}
                            className={`group overflow-hidden rounded-xl border text-left transition-all ${
                              selected
                                ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                                : 'border-slate-200 hover:border-indigo-300 dark:border-slate-700'
                            }`}
                          >
                            <div
                              className="relative h-16 w-full"
                              style={{
                                backgroundColor: preset.baseColor,
                                backgroundImage: preset.previewCss,
                                backgroundSize: preset.tileSizePx
                                  ? `${Math.round(preset.tileSizePx * 0.7)}px`
                                  : 'cover',
                              }}
                            >
                              {selected && (
                                <span className="absolute top-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow-xs">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                            <div className="bg-white p-2 dark:bg-slate-900">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                {preset.name}
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-500 dark:text-slate-400">
                                {preset.description}
                              </div>
                            </div>
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: CUSTOM SOLID COLOR */}
          {activeTab === 'solid' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {SOLID_SWATCHES.map((swatch) => {
                  const selected =
                    currentBg.kind === 'solid' && currentBg.color === swatch.hex;
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      data-testid={`bg-solid-${swatch.hex}`}
                      onClick={() =>
                        updateSettings({
                          customBackground: {
                            ...DEFAULT_CANVAS_BACKGROUND,
                            kind: 'solid',
                            color: swatch.hex,
                            opacity: 1,
                          },
                        })
                      }
                      className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-all ${
                        selected
                          ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/25 dark:bg-indigo-500/15'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-9 w-full rounded-lg border border-black/10 shadow-inner"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                        {swatch.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Pilih Warna Kustom Bebas
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sesuaikan warna kanvas dengan palet brand atau kenyamanan mata kamu.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Custom canvas solid color"
                    value={currentBg.color || '#f8fafc'}
                    onChange={(e) =>
                      updateSettings({
                        customBackground: {
                          ...DEFAULT_CANVAS_BACKGROUND,
                          kind: 'solid',
                          color: e.target.value,
                          opacity: 1,
                        },
                      })
                    }
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300 bg-transparent"
                  />
                  <span className="font-mono-num text-xs font-semibold text-slate-700 uppercase dark:text-slate-200">
                    {currentBg.color || '#F8FAFC'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Overlay Grid Pattern Bar (always visible so users can combine custom bg + grid!) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pola Grid di Atas Latar
              </span>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Kombinasikan latar custom dengan Dots, Lines, Isometric, Cross, atau polos (None).
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
              {GRID_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`bg-grid-${opt.id}`}
                  onClick={() => updateSettings({ gridStyle: opt.id })}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    settings.gridStyle === opt.id
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/80">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Perubahan diterapkan langsung &amp; tersimpan otomatis.
          </span>
          <button
            type="button"
            onClick={onClose}
            data-testid="bg-studio-done-btn"
            className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
