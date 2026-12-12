import type { BoardMetadata, BoardObject, FrameObject } from '@openboard/shared';
import {
  Check,
  ClipboardCopy,
  Download,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  Files,
  Frame as FrameIcon,
  Grid2x2,
  Layers,
  Loader2,
  MousePointerClick,
  Search,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import { BACKGROUND_PRESETS } from '../../utils/backgroundProcessor';
import {
  getLastActiveWebviewId,
  getOpenBoardDesktopBridge,
  isElectronDesktop,
} from '../../utils/desktopBridge';
import {
  copyObjectsAsPngToClipboard,
  downloadBoardJson,
  downloadBoardMarkdown,
  downloadBoardPdf,
  downloadBoardRaster,
  downloadBoardSvg,
  downloadFramesAsMultiPagePdf,
  downloadLayersSeparately,
  generateBoardMarkdown,
  generateBoardSvg,
  inlineRemoteImages,
  parseImportedBoardJson,
  renderObjectsToRasterDataUrl,
  resolveExportObjects,
  type ExportBackgroundMode,
  type ExportFormat,
  type ExportScope,
  type ExportSvgOptions,
} from '../../utils/exportImport';
import { getLayerDisplayName } from './LayersPanel';

interface ExportImportModalProps {
  isOpen: boolean;
  board: BoardMetadata;
  initialScope?: ExportScope;
  initialLayerIds?: string[];
  initialFrameId?: string | null;
  onClose: () => void;
}

const FORMAT_CARDS: ReadonlyArray<{
  id: ExportFormat;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'png', label: 'PNG', hint: 'Tajam + Transparan', icon: FileImage },
  { id: 'jpeg', label: 'JPG', hint: 'Ukuran ringan', icon: FileImage },
  { id: 'webp', label: 'WebP', hint: 'Modern & hemat', icon: FileImage },
  { id: 'svg', label: 'SVG', hint: 'Vektor tak pecah', icon: FileCode2 },
  { id: 'pdf', label: 'PDF', hint: 'Print / Slide Deck', icon: FileText },
  { id: 'markdown', label: 'Markdown', hint: 'Teks & Prompt AI', icon: FileText },
  { id: 'json', label: 'JSON', hint: 'Backup penuh', icon: FileJson },
];

const SOLID_BG_SWATCHES = [
  '#ffffff',
  '#f8fafc',
  '#0b1120',
  '#0f172a',
  '#fef9c3',
  '#eef2ff',
] as const;

export const ExportImportModal: React.FC<ExportImportModalProps> = ({
  isOpen,
  board,
  initialScope,
  initialLayerIds,
  initialFrameId,
  onClose,
}) => {
  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const replaceOrAppendObjects = useBoardDocumentStore((s) => s.importObjects);
  const settings = useCanvasStore((s) => s.settings);
  const theme = useThemeStore((s) => s.theme);
  const pushToast = useToastStore((s) => s.pushToast);

  const desktopMode = isElectronDesktop();
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');

  // Export Studio Pro settings
  const [scope, setScope] = useState<ExportScope>('all');
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<1 | 2 | 3 | 4>(2);
  const [quality, setQuality] = useState(0.92);
  const [bgMode, setBgMode] = useState<ExportBackgroundMode>('canvas');
  const [solidBgColor, setSolidBgColor] = useState('#ffffff');
  const [includeGrid, setIncludeGrid] = useState(false);
  const [padding, setPadding] = useState(32);
  const [excludeBrowsers, setExcludeBrowsers] = useState(true);
  const [includeHidden, setIncludeHidden] = useState(false);

  // Layer picker & Frame picker state
  const [checkedLayerIds, setCheckedLayerIds] = useState<string[]>([]);
  const [layerSearch, setLayerSearch] = useState('');
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [multiPageFramesPdf, setMultiPageFramesPdf] = useState(false);

  // Busy & preview state
  const [busyAction, setBusyAction] = useState<
    null | 'download' | 'copy' | 'batch' | 'browser'
  >(null);
  const [previewInlinedImages, setPreviewInlinedImages] = useState<
    Record<string, string>
  >({});
  const [previewImagesLoading, setPreviewImagesLoading] = useState(false);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);

  // Import state
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    title?: string;
    objects: Record<string, BoardObject>;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const frames = useMemo(
    () =>
      Object.values(objects)
        .filter((o): o is FrameObject => o.type === 'frame')
        .sort((a, b) => {
          if (Math.abs(a.y - b.y) > 120) return a.y - b.y;
          return a.x - b.x;
        }),
    [objects]
  );

  const sortedLayers = useMemo(
    () => Object.values(objects).sort((a, b) => b.zIndex - a.zIndex),
    [objects]
  );

  const visibleSelectedIds = useMemo(
    () => selectedIds.filter((id) => Boolean(objects[id])),
    [objects, selectedIds]
  );

  // Initialize smart defaults whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('export');
    setLayerSearch('');

    const resolvedInitialScope: ExportScope =
      initialScope ??
      (visibleSelectedIds.length > 0 ? 'selection' : 'all');
    setScope(resolvedInitialScope);

    if (initialLayerIds && initialLayerIds.length > 0) {
      setCheckedLayerIds(initialLayerIds);
    } else if (visibleSelectedIds.length > 0) {
      setCheckedLayerIds(visibleSelectedIds);
    } else {
      setCheckedLayerIds(
        sortedLayers
          .filter((o) => !o.hidden && o.type !== 'browser')
          .map((o) => o.id)
      );
    }

    const firstFrame = initialFrameId ?? frames[0]?.id ?? null;
    setSelectedFrameId(firstFrame);
    setMultiPageFramesPdf(resolvedInitialScope === 'frames-pdf');

    // When exporting a single selected image, default to tight transparent PNG!
    const singleSelected =
      resolvedInitialScope === 'selection' &&
      visibleSelectedIds.length === 1 &&
      objects[visibleSelectedIds[0]!]?.type === 'image';
    if (singleSelected) {
      setBgMode('transparent');
      setPadding(0);
    } else if (resolvedInitialScope === 'frame') {
      setBgMode('canvas');
      setPadding(0);
    } else {
      setBgMode('canvas');
      setPadding(32);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialScope, initialFrameId]);

  // Resolve active canvas background color (respecting Custom Background Studio!)
  const resolvedCanvasBg = useMemo(() => {
    const custom = settings.customBackground;
    if (custom?.kind === 'solid' && custom.color) {
      return custom.color;
    }
    if (custom?.kind === 'preset' && custom.presetId) {
      const preset = BACKGROUND_PRESETS.find((p) => p.id === custom.presetId);
      if (preset?.baseColor) return preset.baseColor;
    }
    if (custom?.kind === 'image' && custom.color) {
      return custom.color;
    }
    if (settings.canvasSurface === 'warm') {
      return theme === 'dark' ? '#1c1917' : '#faf6ef';
    }
    if (settings.canvasSurface === 'blueprint') {
      return theme === 'dark' ? '#081b33' : '#eff6ff';
    }
    return theme === 'dark' ? '#0b1120' : '#f8fafc';
  }, [settings.canvasSurface, settings.customBackground, theme]);

  const effectiveScope: ExportScope =
    scope === 'frame' && multiPageFramesPdf ? 'frames-pdf' : scope;

  const resolvedTarget = useMemo(() => {
    if (effectiveScope === 'frames-pdf') {
      const firstFrameId = selectedFrameId ?? frames[0]?.id ?? null;
      return resolveExportObjects(objects, {
        scope: 'frame',
        frameId: firstFrameId,
        excludeBrowsers,
        includeHidden,
      });
    }
    return resolveExportObjects(objects, {
      scope: effectiveScope,
      selectedIds: visibleSelectedIds,
      layerIds: checkedLayerIds,
      frameId: selectedFrameId,
      excludeBrowsers,
      includeHidden,
    });
  }, [
    checkedLayerIds,
    effectiveScope,
    excludeBrowsers,
    frames,
    includeHidden,
    objects,
    selectedFrameId,
    visibleSelectedIds,
  ]);

  const svgExportOptions = useMemo<ExportSvgOptions>(() => {
    const effectiveBgColor =
      bgMode === 'solid' ? solidBgColor : resolvedCanvasBg;
    const isTransparent =
      bgMode === 'transparent' &&
      format !== 'jpeg' &&
      format !== 'pdf';
    return {
      includeBackground: !isTransparent,
      backgroundColor: effectiveBgColor,
      includeGrid: includeGrid && !isTransparent,
      gridStyle: settings.gridStyle === 'none' ? 'dots' : settings.gridStyle,
      gridSize: settings.gridSize,
      gridColor:
        theme === 'dark' && bgMode === 'canvas'
          ? 'rgba(148, 163, 184, 0.24)'
          : 'rgba(100, 116, 139, 0.22)',
      padding,
      fixedBounds:
        effectiveScope === 'frame' || effectiveScope === 'frames-pdf'
          ? resolvedTarget.frameBounds ?? null
          : null,
      includeHidden: includeHidden || scope === 'layers',
    };
  }, [
    bgMode,
    effectiveScope,
    format,
    includeGrid,
    includeHidden,
    padding,
    resolvedCanvasBg,
    resolvedTarget.frameBounds,
    scope,
    settings.gridSize,
    settings.gridStyle,
    solidBgColor,
    theme,
  ]);

  // Inline remote images asynchronously for accurate live preview (including Pinterest & /api/v1/assets photos!)
  useEffect(() => {
    if (!isOpen || activeTab !== 'export') return;
    let cancelled = false;
    const remoteImages = Object.values(resolvedTarget.objects).filter(
      (o) => o.type === 'image' && !o.src.startsWith('data:')
    );
    if (remoteImages.length === 0) {
      setPreviewImagesLoading(false);
      return;
    }
    setPreviewImagesLoading(true);
    void inlineRemoteImages(resolvedTarget.objects)
      .then((map) => {
        if (cancelled) return;
        const settled: Record<string, string> = {};
        for (const imgObj of remoteImages) {
          settled[imgObj.id] = map[imgObj.id] ?? '';
        }
        setPreviewInlinedImages((prev) => ({ ...prev, ...settled }));
      })
      .finally(() => {
        if (!cancelled) setPreviewImagesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, isOpen, resolvedTarget.objects]);

  const allPreviewImagesSettled = useMemo(
    () =>
      Object.values(resolvedTarget.objects).every(
        (o) =>
          o.type !== 'image' ||
          o.src.startsWith('data:') ||
          Object.prototype.hasOwnProperty.call(previewInlinedImages, o.id)
      ),
    [previewInlinedImages, resolvedTarget.objects]
  );

  // Generate live SVG preview blob URL (XSS-safe <img> preview)
  const previewSvgMeta = useMemo(() => {
    if (
      !isOpen ||
      activeTab !== 'export' ||
      resolvedTarget.list.length === 0 ||
      previewImagesLoading ||
      !allPreviewImagesSettled
    ) {
      return null;
    }
    return generateBoardSvg(resolvedTarget.objects, {
      ...svgExportOptions,
      inlinedImages: previewInlinedImages,
    });
  }, [
    activeTab,
    allPreviewImagesSettled,
    isOpen,
    previewImagesLoading,
    previewInlinedImages,
    resolvedTarget.list.length,
    resolvedTarget.objects,
    svgExportOptions,
  ]);

  useEffect(() => {
    if (!previewSvgMeta) {
      setPreviewImgUrl(null);
      return;
    }
    const blob = new Blob([previewSvgMeta.svg], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    setPreviewImgUrl(url);
    return () => {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }, [previewSvgMeta]);

  const markdownPreview = useMemo(() => {
    if (!isOpen || format !== 'markdown') return '';
    return generateBoardMarkdown(board, resolvedTarget.objects);
  }, [board, format, isOpen, resolvedTarget.objects]);

  const filteredLayerChecklist = useMemo(() => {
    const q = layerSearch.trim().toLowerCase();
    if (!q) return sortedLayers;
    return sortedLayers.filter((o) => {
      const name = getLayerDisplayName(o).toLowerCase();
      return name.includes(q) || o.type.includes(q);
    });
  }, [layerSearch, sortedLayers]);

  if (!isOpen) return null;

  const totalCount = Object.keys(objects).length;
  const exportCount = resolvedTarget.list.length;
  const isRasterFormat =
    format === 'png' || format === 'jpeg' || format === 'webp';
  const outPixelW = previewSvgMeta
    ? Math.min(8192, Math.round(previewSvgMeta.width * (isRasterFormat || format === 'pdf' ? scale : 1)))
    : 0;
  const outPixelH = previewSvgMeta
    ? Math.min(8192, Math.round(previewSvgMeta.height * (isRasterFormat || format === 'pdf' ? scale : 1)))
    : 0;

  const toggleLayerChecked = (id: string) => {
    setCheckedLayerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePrimaryExport = async () => {
    if (exportCount === 0 && effectiveScope !== 'frames-pdf') {
      pushToast({
        title: 'Tidak ada objek untuk di-export pada pilihan ini',
        variant: 'info',
      });
      return;
    }
    setBusyAction('download');
    try {
      const suffix = resolvedTarget.scopeLabel;
      if (format === 'json') {
        downloadBoardJson(board, resolvedTarget.objects);
      } else if (format === 'markdown') {
        downloadBoardMarkdown(board, resolvedTarget.objects, suffix);
      } else if (format === 'svg') {
        await downloadBoardSvg(board, resolvedTarget.objects, {
          ...svgExportOptions,
          fileNameSuffix: suffix,
        });
      } else if (format === 'pdf') {
        if (effectiveScope === 'frames-pdf' || (scope === 'frame' && multiPageFramesPdf)) {
          const pages = await downloadFramesAsMultiPagePdf(board, objects, {
            ...svgExportOptions,
            scale,
            excludeBrowsers,
          });
          pushToast({
            title: `PDF Multi-Halaman (${pages} Frame) berhasil diunduh`,
            variant: 'success',
          });
          return;
        }
        await downloadBoardPdf(board, resolvedTarget.objects, {
          ...svgExportOptions,
          scale,
          fileNameSuffix: suffix,
        });
      } else {
        await downloadBoardRaster(board, resolvedTarget.objects, {
          ...svgExportOptions,
          format,
          scale,
          quality,
          fileNameSuffix: suffix,
        });
      }

      pushToast({
        title: `Berhasil export ${format.toUpperCase()} (${exportCount} objek)`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: `Gagal export ${format.toUpperCase()}`,
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyPng = async () => {
    if (exportCount === 0) return;
    setBusyAction('copy');
    try {
      const { pixelWidth, pixelHeight } = await copyObjectsAsPngToClipboard(
        resolvedTarget.objects,
        {
          ...svgExportOptions,
          scale,
        }
      );
      pushToast({
        title: `PNG disalin ke Clipboard (${pixelWidth}×${pixelHeight} px)`,
        description: 'Tinggal Ctrl + V di WhatsApp, Notion, ChatGPT, atau Canva!',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal menyalin PNG ke clipboard',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleBatchLayerExport = async () => {
    if (checkedLayerIds.length === 0) return;
    setBusyAction('batch');
    try {
      const batchFmt: 'png' | 'jpeg' | 'webp' | 'svg' =
        format === 'svg' || format === 'jpeg' || format === 'webp'
          ? format
          : 'png';
      const exported = await downloadLayersSeparately(
        board,
        objects,
        checkedLayerIds,
        {
          ...svgExportOptions,
          outputFormat: batchFmt,
          scale,
          quality,
          excludeBrowsers,
        }
      );
      pushToast({
        title: `${exported} file layer terpisah berhasil diunduh (${batchFmt.toUpperCase()})`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal export per layer',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendExportToBrowser = async () => {
    const bridge = getOpenBoardDesktopBridge();
    if (!bridge?.uploadImageToWebview || exportCount === 0) return;
    setBusyAction('browser');
    try {
      const { dataUrl } = await renderObjectsToRasterDataUrl(
        resolvedTarget.objects,
        {
          ...svgExportOptions,
          format: 'png',
          scale: Math.min(2, scale) as 1 | 2,
        }
      );
      const res = await bridge.uploadImageToWebview({
        dataUrl,
        filename: `${board.title || 'openboard-export'}.png`,
        targetWebContentsId: getLastActiveWebviewId(),
      });
      if (res.ok) {
        pushToast({
          title: 'Gambar dikirim langsung ke kotak Upload Browser!',
          description: res.pageTitle ? `Target: ${res.pageTitle}` : undefined,
          variant: 'success',
        });
        onClose();
      } else {
        await bridge.copyImageToClipboard?.(dataUrl);
        pushToast({
          title: res.error || 'Kotak upload belum terbuka di browser',
          description:
            'Gambar sudah otomatis disalin ke Clipboard — buka kotak upload di browser atau tekan Ctrl+V.',
          variant: 'info',
        });
      }
    } catch {
      pushToast({
        title: 'Gagal mengirim gambar ke browser',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImportError(null);
    setImportPreview(null);
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseImportedBoardJson(text);
      setImportPreview({
        fileName: file.name,
        title: parsed.title,
        objects: parsed.objects,
      });
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Invalid OpenBoard JSON file.'
      );
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview) return;
    replaceOrAppendObjects(importPreview.objects, importMode);
    pushToast({
      title: `Imported ${Object.keys(importPreview.objects).length} objects`,
      description:
        importMode === 'replace'
          ? 'Replaced current board contents.'
          : 'Appended to current board.',
      variant: 'success',
    });
    setImportPreview(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        data-testid="export-studio-modal"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="export-import-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Export Studio Pro &amp; Import
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {board.title} · {totalCount} total objek · {frames.length} frame
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                data-testid="export-modal-tab-export"
                onClick={() => setActiveTab('export')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  activeTab === 'export'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                Export
              </button>
              <button
                type="button"
                data-testid="export-modal-tab-import"
                onClick={() => setActiveTab('import')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  activeTab === 'import'
                    ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close export dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {activeTab === 'export' ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
            {/* LEFT COLUMN: Scope, Layers, Format, Quality & Background Controls */}
            <div className="space-y-4 border-b border-slate-200/80 p-4 md:col-span-6 md:overflow-y-auto md:border-r md:border-b-0 dark:border-slate-800">
              {/* 1. Target / Scope */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  1. Target Export
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(
                    [
                      {
                        id: 'all' as const,
                        label: 'Semua Board',
                        icon: Grid2x2,
                        disabled: false,
                      },
                      {
                        id: 'selection' as const,
                        label: `Terpilih (${visibleSelectedIds.length})`,
                        icon: MousePointerClick,
                        disabled: visibleSelectedIds.length === 0,
                      },
                      {
                        id: 'layers' as const,
                        label: `Layer (${checkedLayerIds.length})`,
                        icon: Layers,
                        disabled: totalCount === 0,
                      },
                      {
                        id: 'frame' as const,
                        label: `Frame (${frames.length})`,
                        icon: FrameIcon,
                        disabled: frames.length === 0,
                      },
                    ] as const
                  ).map(({ id, label, icon: Icon, disabled }) => (
                    <button
                      key={id}
                      type="button"
                      data-testid={`export-scope-${id}`}
                      disabled={disabled}
                      onClick={() => {
                        setScope(id);
                        if (id !== 'frame') setMultiPageFramesPdf(false);
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                        scope === id
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-2xs dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>

                {/* Scope-specific controls: Layer Picker */}
                {scope === 'layers' && (
                  <div
                    data-testid="export-layer-picker"
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-slate-800/50"
                  >
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={layerSearch}
                          onChange={(e) => setLayerSearch(e.target.value)}
                          placeholder="Cari layer..."
                          className="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2 pl-6 text-[11px] text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckedLayerIds(
                            sortedLayers
                              .filter((o) => !excludeBrowsers || o.type !== 'browser')
                              .map((o) => o.id)
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckedLayerIds([])}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        Kosongkan
                      </button>
                    </div>
                    <div className="max-h-36 space-y-0.5 overflow-y-auto pr-1">
                      {filteredLayerChecklist.map((obj) => {
                        const checked = checkedLayerIds.includes(obj.id);
                        return (
                          <button
                            key={obj.id}
                            type="button"
                            data-testid={`export-layer-item-${obj.id}`}
                            onClick={() => toggleLayerChecked(obj.id)}
                            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition-colors ${
                              checked
                                ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-indigo-600 bg-indigo-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {checked && <Check className="h-2.5 w-2.5" />}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {getLayerDisplayName(obj)}
                            </span>
                            <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 uppercase dark:bg-slate-700 dark:text-slate-300">
                              {obj.type}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Scope-specific controls: Frame Picker & Multi-Page PDF */}
                {scope === 'frame' && frames.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-slate-800/50">
                    <div className="flex flex-wrap gap-1.5">
                      {frames.map((frame, idx) => (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() => {
                            setSelectedFrameId(frame.id);
                            setMultiPageFramesPdf(false);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            !multiPageFramesPdf && selectedFrameId === frame.id
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {idx + 1}. {frame.title || 'Frame'}
                        </button>
                      ))}
                    </div>
                    {frames.length >= 1 && (
                      <label className="flex cursor-pointer items-center justify-between rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] dark:bg-slate-900/70">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Export semua {frames.length} Frame → PDF Multi-Halaman (Slide Deck)
                        </span>
                        <input
                          type="checkbox"
                          data-testid="export-multipage-pdf-checkbox"
                          checked={multiPageFramesPdf}
                          onChange={(e) => {
                            setMultiPageFramesPdf(e.target.checked);
                            if (e.target.checked) setFormat('pdf');
                          }}
                          className="h-3.5 w-3.5 accent-indigo-600"
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Smart filters */}
                <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={excludeBrowsers}
                      onChange={(e) => setExcludeBrowsers(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    Sembunyikan widget Browser
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeHidden}
                      onChange={(e) => setIncludeHidden(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    Sertakan layer tersembunyi
                  </label>
                </div>
              </div>

              {/* 2. Format */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  2. Format File
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {FORMAT_CARDS.map(({ id, label, hint, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      data-testid={`export-format-${id}`}
                      onClick={() => {
                        setFormat(id);
                        if (id !== 'pdf') setMultiPageFramesPdf(false);
                      }}
                      className={`flex flex-col items-start rounded-xl border p-2 text-left transition-all ${
                        format === id
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-2xs dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-[11px] font-bold">{label}</span>
                      </div>
                      <span className="mt-0.5 line-clamp-1 text-[9px] text-slate-400">
                        {hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Scale, Background, Grid & Padding (for visual formats) */}
              {format !== 'json' && format !== 'markdown' && (
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  {/* Resolution Scale */}
                  {(isRasterFormat || format === 'pdf') && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Resolusi / Skala
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
                        {([1, 2, 3, 4] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            data-testid={`export-scale-${s}x`}
                            onClick={() => setScale(s)}
                            className={`font-mono-num rounded-md px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                              scale === s
                                ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {s}×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* JPG / WebP Quality */}
                  {(format === 'jpeg' || format === 'webp') && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          Kualitas Kompresi
                        </span>
                        <span className="font-mono-num font-bold text-indigo-600 dark:text-indigo-400">
                          {Math.round(quality * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={100}
                        step={2}
                        value={Math.round(quality * 100)}
                        onChange={(e) => setQuality(Number(e.target.value) / 100)}
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </div>
                  )}

                  {/* Background Mode */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Latar Belakang
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
                        {(
                          [
                            { id: 'transparent', label: 'Transparan' },
                            { id: 'canvas', label: 'Kanvas' },
                            { id: 'solid', label: 'Solid' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`export-bg-${opt.id}`}
                            disabled={
                              opt.id === 'transparent' &&
                              (format === 'jpeg' || format === 'pdf')
                            }
                            onClick={() => setBgMode(opt.id)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-40 ${
                              bgMode === opt.id
                                ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {bgMode === 'solid' && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {SOLID_BG_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setSolidBgColor(hex)}
                            style={{ backgroundColor: hex }}
                            className={`h-5 w-5 rounded-full border ${
                              solidBgColor === hex
                                ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom solid export background color"
                          value={solidBgColor}
                          onChange={(e) => setSolidBgColor(e.target.value)}
                          className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
                        />
                      </div>
                    )}

                    {bgMode !== 'transparent' && (
                      <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <span>Sertakan pola Grid / Dots kanvas</span>
                        <input
                          type="checkbox"
                          checked={includeGrid}
                          onChange={(e) => setIncludeGrid(e.target.checked)}
                          className="h-3.5 w-3.5 accent-indigo-600"
                        />
                      </label>
                    )}
                  </div>

                  {/* Padding / Margin Slider */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Margin / Padding
                      </span>
                      <span className="font-mono-num font-bold text-slate-700 dark:text-slate-200">
                        {padding} px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={4}
                      value={padding}
                      onChange={(e) => setPadding(Number(e.target.value))}
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Live Visual Preview & Action Buttons */}
            <div className="flex flex-col justify-between gap-3 bg-slate-50/70 p-4 md:col-span-6 dark:bg-slate-950/50">
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    Live Preview
                  </span>
                  <span
                    data-testid="export-dimensions-badge"
                    className="font-mono-num rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {format === 'markdown'
                      ? `${markdownPreview.length} karakter · ${exportCount} objek`
                      : format === 'json'
                        ? `${exportCount} objek (Lossless JSON)`
                        : exportCount > 0
                          ? `${outPixelW} × ${outPixelH} px · ${exportCount} objek`
                          : '0 objek'}
                  </span>
                </div>

                {/* Live Preview Stage */}
                <div
                  data-testid="export-live-preview"
                  style={
                    format !== 'markdown' && format !== 'json'
                      ? {
                          backgroundImage:
                            'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)',
                          backgroundSize: '16px 16px',
                          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                        }
                      : undefined
                  }
                  className="flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-900/80"
                >
                  {exportCount === 0 ? (
                    <p className="text-center text-xs text-slate-400">
                      Pilih minimal 1 item / layer untuk melihat pratinjau export.
                    </p>
                  ) : format === 'markdown' ? (
                    <pre className="max-h-72 w-full overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-200">
                      {markdownPreview}
                    </pre>
                  ) : format === 'json' ? (
                    <div className="space-y-1.5 text-center">
                      <FileJson className="mx-auto h-10 w-10 text-indigo-500" />
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        OpenBoard Lossless JSON Backup
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Menyimpan {exportCount} objek lengkap (posisi, gaya, teks, crop &amp; konektor).
                      </p>
                    </div>
                  ) : previewImgUrl ? (
                    <img
                      src={previewImgUrl}
                      alt="Pratinjau hasil export"
                      className="max-h-[300px] max-w-full rounded-lg object-contain shadow-md"
                    />
                  ) : (
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                  )}
                </div>
              </div>

              {/* Primary & Quick Transfer Actions */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="export-download-btn"
                    disabled={busyAction !== null || (exportCount === 0 && effectiveScope !== 'frames-pdf')}
                    onClick={() => void handlePrimaryExport()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busyAction === 'download' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    {effectiveScope === 'frames-pdf'
                      ? `Download PDF (${frames.length} Slide)`
                      : `Download ${format.toUpperCase()}`}
                  </button>

                  <button
                    type="button"
                    data-testid="export-copy-png-btn"
                    disabled={busyAction !== null || exportCount === 0}
                    onClick={() => void handleCopyPng()}
                    title="Salin hasil pratinjau sebagai PNG ke Clipboard"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {busyAction === 'copy' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ClipboardCopy className="h-3.5 w-3.5" />
                    )}
                    Salin PNG
                  </button>
                </div>

                {/* Secondary power actions: Batch per-layer export & Send straight to Native Browser Upload! */}
                <div className="flex flex-wrap items-center gap-2">
                  {scope === 'layers' && checkedLayerIds.length >= 2 && (
                    <button
                      type="button"
                      data-testid="export-batch-layers-btn"
                      disabled={busyAction !== null}
                      onClick={() => void handleBatchLayerExport()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                    >
                      {busyAction === 'batch' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Files className="h-3.5 w-3.5" />
                      )}
                      Export {checkedLayerIds.length} Layer Terpisah
                    </button>
                  )}

                  {desktopMode && (
                    <button
                      type="button"
                      data-testid="export-send-browser-btn"
                      disabled={busyAction !== null || exportCount === 0}
                      onClick={() => void handleSendExportToBrowser()}
                      title="Kirim langsung gambar ini ke kotak Upload yang sedang terbuka di Native Browser (mis. Pinterest Visual Search)"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                    >
                      {busyAction === 'browser' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Kirim ke Upload Browser
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* IMPORT JSON TAB */
          <div className="space-y-3 p-5">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Import mode
              </span>
              <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-700">
                {(['replace', 'append'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setImportMode(mode)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      importMode === mode
                        ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-indigo-500"
            >
              <Upload className="mb-2 h-6 w-6 text-indigo-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Choose an `.openboard.json` file
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                Preserves positions, colors, text, groups, and connector attachments
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleSelectJsonFile}
              aria-label="Choose JSON board file"
              className="hidden"
            />

            {importError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                {importError}
              </div>
            )}

            {importPreview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  Ready to import: {importPreview.fileName}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                  Found {Object.keys(importPreview.objects).length} valid objects
                  {importPreview.title ? ` from "${importPreview.title}"` : ''}.
                </p>
                <div className="mt-2.5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Import objects
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
