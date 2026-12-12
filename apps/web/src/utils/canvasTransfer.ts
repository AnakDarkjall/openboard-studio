import type { BoardObject } from '@openboard/shared';
import {
  getLastActiveWebviewId,
  getOpenBoardDesktopBridge,
  type UploadToWebviewResult,
} from './desktopBridge';
import {
  copyObjectsAsPngToClipboard,
  renderObjectsToRasterDataUrl,
  resolveExportObjects,
} from './exportImport';

export interface RenderedTransferAsset {
  dataUrl: string;
  filename: string;
  pixelWidth: number;
  pixelHeight: number;
}

function buildTransferFilename(
  allObjects: Record<string, BoardObject>,
  targetIds: string[]
): string {
  const first = targetIds.length === 1 ? allObjects[targetIds[0]!] : undefined;
  const rawBase =
    first?.layerName?.trim() ||
    (first?.type === 'image'
      ? first.alt
      : first?.type === 'frame'
        ? first.title
        : targetIds.length > 1
          ? `openboard-selection-${targetIds.length}`
          : 'openboard-image');
  const safe =
    rawBase
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 42) || 'openboard-image';
  return `${safe}.png`;
}

/**
 * Renders one or more canvas objects (including cropped/masked/flipped images
 * or full multi-object selections) to a clean PNG ready for dragging out to
 * Pinterest / Google Lens / ChatGPT / external apps or pasting to clipboard.
 */
export async function renderSelectionForTransfer(
  allObjects: Record<string, BoardObject>,
  targetIds: string[]
): Promise<RenderedTransferAsset> {
  const resolved = resolveExportObjects(allObjects, {
    scope: 'selection',
    selectedIds: targetIds,
    excludeBrowsers: true,
    includeHidden: false,
  });
  if (resolved.list.length === 0) {
    throw new Error('Pilih minimal satu objek atau gambar di kanvas.');
  }

  const isSingleImage =
    resolved.list.length === 1 && resolved.list[0]!.type === 'image';
  const { dataUrl, pixelWidth, pixelHeight } = await renderObjectsToRasterDataUrl(
    resolved.objects,
    {
      format: 'png',
      scale: 2,
      includeBackground: false,
      padding: isSingleImage ? 0 : 16,
    }
  );

  return {
    dataUrl,
    filename: buildTransferFilename(allObjects, targetIds),
    pixelWidth,
    pixelHeight,
  };
}

/**
 * 1-click transfer of selected canvas image(s) directly into an open upload
 * box / file input inside the active Native 60fps Browser tab (e.g. Pinterest
 * "Upload an image to search", Google Lens, ChatGPT, Canva, Remove.bg).
 *
 * Also copies the PNG to the clipboard as a seamless fallback if no upload box
 * is currently open on the page.
 */
export async function sendSelectionToBrowserUpload(
  allObjects: Record<string, BoardObject>,
  targetIds: string[]
): Promise<UploadToWebviewResult & { copiedFallback?: boolean }> {
  const bridge = getOpenBoardDesktopBridge();
  if (!bridge?.uploadImageToWebview) {
    return {
      ok: false,
      error: 'Fitur ini tersedia di aplikasi Desktop (Electron).',
    };
  }

  const asset = await renderSelectionForTransfer(allObjects, targetIds);
  const result = await bridge.uploadImageToWebview({
    dataUrl: asset.dataUrl,
    filename: asset.filename,
    targetWebContentsId: getLastActiveWebviewId(),
  });

  if (result.ok) {
    return result;
  }

  // Copy PNG to native clipboard automatically so user can immediately press Ctrl+V too
  let copiedFallback = false;
  if (bridge.copyImageToClipboard) {
    copiedFallback = await bridge.copyImageToClipboard(asset.dataUrl);
  }
  return { ...result, copiedFallback };
}

/**
 * Prepares a real temp PNG file on disk so Electron `startDrag` can initiate a
 * genuine OS-level file drag into embedded webviews (Pinterest dropzone) or
 * external apps (Chrome, Photoshop, Discord, Desktop).
 */
export async function prepareSelectionDragFile(
  allObjects: Record<string, BoardObject>,
  targetIds: string[]
): Promise<string | null> {
  const bridge = getOpenBoardDesktopBridge();
  if (!bridge?.prepareDragFile) return null;
  const asset = await renderSelectionForTransfer(allObjects, targetIds);
  return bridge.prepareDragFile(asset.dataUrl, asset.filename);
}

/**
 * Copies the selected canvas objects as a crisp PNG image to the clipboard.
 */
export async function copySelectionAsPng(
  allObjects: Record<string, BoardObject>,
  targetIds: string[]
): Promise<{ pixelWidth: number; pixelHeight: number }> {
  const resolved = resolveExportObjects(allObjects, {
    scope: 'selection',
    selectedIds: targetIds,
    excludeBrowsers: true,
    includeHidden: false,
  });
  if (resolved.list.length === 0) {
    throw new Error('Pilih minimal satu objek terlebih dahulu.');
  }
  const isSingleImage =
    resolved.list.length === 1 && resolved.list[0]!.type === 'image';
  return copyObjectsAsPngToClipboard(resolved.objects, {
    format: 'png',
    scale: 2,
    includeBackground: false,
    padding: isSingleImage ? 0 : 16,
  });
}
