import type { BoardObject } from '@openboard/shared';
import {
  ClipboardCopy,
  Download,
  GripVertical,
  Loader2,
  Send,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useToastStore } from '../../store/toastStore';
import {
  copySelectionAsPng,
  prepareSelectionDragFile,
  sendSelectionToBrowserUpload,
} from '../../utils/canvasTransfer';
import {
  getOpenBoardDesktopBridge,
  isElectronDesktop,
} from '../../utils/desktopBridge';

interface SelectionTransferBarProps {
  objects: Record<string, BoardObject>;
  selectedIds: string[];
  compact?: boolean;
}

export const SelectionTransferBar: React.FC<SelectionTransferBarProps> = ({
  objects,
  selectedIds,
  compact = false,
}) => {
  const openExportDialog = useCanvasStore((s) => s.openExportDialog);
  const pushToast = useToastStore((s) => s.pushToast);
  const desktopMode = isElectronDesktop();
  const bridge = getOpenBoardDesktopBridge();

  const [preparedFilePath, setPreparedFilePath] = useState<string | null>(null);
  const [preparingDrag, setPreparingDrag] = useState(false);
  const [busyAction, setBusyAction] = useState<null | 'upload' | 'copy'>(null);

  const selectionSignature = useMemo(() => {
    return selectedIds
      .map((id) => {
        const o = objects[id];
        if (!o) return id;
        const imgExtra =
          o.type === 'image'
            ? `${o.crop ? JSON.stringify(o.crop) : ''}:${o.cropShape ?? ''}:${o.flipX ? 1 : 0}:${o.flipY ? 1 : 0}`
            : '';
        return `${id}:${o.updatedAt}:${o.width}x${o.height}:${imgExtra}`;
      })
      .join('|');
  }, [objects, selectedIds]);

  const latestRef = useRef({ objects, selectedIds });
  latestRef.current = { objects, selectedIds };

  // Pre-stage real PNG temp file in Electron so OS Drag-Out (`startDrag`) starts with 0ms latency!
  useEffect(() => {
    if (!desktopMode || selectedIds.length === 0) {
      setPreparedFilePath(null);
      return;
    }
    let cancelled = false;
    setPreparedFilePath(null);
    const timer = window.setTimeout(() => {
      setPreparingDrag(true);
      void prepareSelectionDragFile(
        latestRef.current.objects,
        latestRef.current.selectedIds
      )
        .then((filePath) => {
          if (!cancelled) setPreparedFilePath(filePath);
        })
        .catch(() => {
          if (!cancelled) setPreparedFilePath(null);
        })
        .finally(() => {
          if (!cancelled) setPreparingDrag(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [desktopMode, selectionSignature, selectedIds.length]);

  const singleImage =
    selectedIds.length === 1 && objects[selectedIds[0]!]?.type === 'image'
      ? objects[selectedIds[0]!]
      : null;

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (desktopMode && bridge?.startFileDrag) {
      e.preventDefault();
      if (preparedFilePath) {
        bridge.startFileDrag(preparedFilePath);
      } else {
        pushToast({
          title: 'Sedang menyiapkan file gambar, coba seret lagi dalam 1 detik...',
          variant: 'info',
        });
      }
      return;
    }

    // Standard web drag fallback when running outside Electron Desktop
    if (singleImage && singleImage.type === 'image') {
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('text/uri-list', singleImage.src);
      e.dataTransfer.setData(
        'text/html',
        `<img src="${singleImage.src}" alt="${singleImage.alt.replace(/"/g, '&quot;')}" />`
      );
    }
  };

  const handleSendToBrowser = async () => {
    setBusyAction('upload');
    try {
      const res = await sendSelectionToBrowserUpload(objects, selectedIds);
      if (res.ok) {
        pushToast({
          title: 'Gambar dikirim langsung ke kotak Upload Browser!',
          description: res.pageTitle
            ? `Berhasil diunggah ke ${res.pageTitle}`
            : undefined,
          variant: 'success',
        });
      } else {
        pushToast({
          title: res.error || 'Kotak upload belum terbuka di browser',
          description: res.copiedFallback
            ? 'PNG sudah disalin ke Clipboard — buka kotak upload di Pinterest/web atau tekan Ctrl+V.'
            : 'Buka dulu kotak "Upload an image" di Pinterest / situs tujuan, lalu klik lagi.',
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

  const handleCopyPng = async () => {
    setBusyAction('copy');
    try {
      const { pixelWidth, pixelHeight } = await copySelectionAsPng(
        objects,
        selectedIds
      );
      pushToast({
        title: `Disalin sebagai PNG (${pixelWidth}×${pixelHeight} px)`,
        description: 'Tinggal Ctrl + V ke Pinterest, ChatGPT, WhatsApp, atau Canva.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal menyalin PNG',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const hasBrowserInBoard = useMemo(
    () => Object.values(objects).some((o) => o.type === 'browser'),
    [objects]
  );

  return (
    <div
      data-testid="selection-transfer-bar"
      className={`space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-2 dark:border-emerald-500/25 dark:bg-emerald-950/25 ${
        compact ? '' : 'mt-2'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-300">
          Kirim ke Browser &amp; Export
        </span>
        {desktopMode && (
          <span className="text-[9px] text-emerald-600/80 dark:text-emerald-400/80">
            {preparingDrag ? 'Menyiapkan...' : preparedFilePath ? 'Siap diseret' : ''}
          </span>
        )}
      </div>

      {/* Native OS File Drag-Out Handle -> Drop straight into Pinterest Visual Search / ChatGPT / Chrome! */}
      {desktopMode && (
        <div
          data-testid="native-drag-out-btn"
          draggable
          onDragStart={handleDragStart}
          title="Tahan & seret tombol ini langsung ke kotak 'Upload an image to search' di Pinterest, Google Lens, ChatGPT, atau aplikasi Windows lain!"
          className={`flex cursor-grab items-center justify-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 text-[11px] font-bold transition-all select-none active:cursor-grabbing ${
            preparedFilePath
              ? 'border-emerald-500/70 bg-emerald-600 text-white shadow-xs hover:bg-emerald-500'
              : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
          }`}
        >
          {preparingDrag ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <GripVertical className="h-3.5 w-3.5" />
          )}
          Seret Gambar ke Pinterest / Web / App
        </div>
      )}

      {/* 1-Click Send directly into open Upload Dialog inside Native Browser */}
      {desktopMode && (
        <button
          type="button"
          data-testid="send-to-browser-upload-btn"
          disabled={busyAction !== null}
          onClick={() => void handleSendToBrowser()}
          title={
            hasBrowserInBoard
              ? '1 klik langsung unggah gambar ini ke kotak upload yang sedang terbuka di Native Browser (Pinterest, Google Lens, ChatGPT, dll.)'
              : 'Buka Native Browser 60 FPS dulu, lalu klik untuk langsung unggah gambar ini'
          }
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
        >
          {busyAction === 'upload' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Kirim ke Upload Browser
        </button>
      )}

      {/* Quick Copy PNG & Export Selection */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="quick-copy-png-btn"
          disabled={busyAction !== null}
          onClick={() => void handleCopyPng()}
          title="Salin gambar terpilih sebagai PNG (Ctrl+Shift+C)"
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {busyAction === 'copy' ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <ClipboardCopy className="h-3 w-3" />
          )}
          Salin PNG
        </button>

        <button
          type="button"
          data-testid="quick-export-selection-btn"
          onClick={() => openExportDialog({ scope: 'selection' })}
          title="Buka Export Studio Pro khusus item terpilih"
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
        >
          <Download className="h-3 w-3" />
          Export Pilihan
        </button>
      </div>
    </div>
  );
};
