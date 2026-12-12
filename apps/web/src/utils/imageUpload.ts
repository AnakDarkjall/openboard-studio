import type { ImageObject, Point } from '@openboard/shared';
import { apiClient } from '../api/client';
import { useCollaborationStore } from '../store/collaborationStore';
import { useDashboardStore } from '../store/dashboardStore';
import { createObjectId } from './templateObjects';

export const OPENBOARD_IMAGE_DRAG_MIME = 'application/x-openboard-image';

export interface DroppedWebImagePayload {
  url: string;
  fallbackDataUrl?: string;
  alt: string;
  width?: number;
  height?: number;
}

function dataUrlToFile(dataUrl: string, fileName: string): File | null {
  try {
    const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!match?.[1] || !match?.[2]) return null;
    const mime = match[1].toLowerCase();
    const binary = window.atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext =
      mime === 'image/jpeg'
        ? '.jpg'
        : mime === 'image/webp'
          ? '.webp'
          : mime === 'image/gif'
            ? '.gif'
            : '.png';
    const cleanBase =
      fileName.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48) ||
      'live-capture';
    return new File([bytes], `${cleanBase}${ext}`, { type: mime });
  } catch {
    return null;
  }
}

function measureImageDataUrl(
  src: string
): Promise<{ naturalWidth: number; naturalHeight: number }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () =>
      resolve({
        naturalWidth: Math.max(1, img.naturalWidth || 400),
        naturalHeight: Math.max(1, img.naturalHeight || 300),
      });
    img.onerror = () => reject(new Error('Unsupported or corrupted image file'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) reject(new Error('Empty image data'));
      else resolve(src);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extracts a dragged image payload from either our In-Canvas Smart Web Browser
 * (`application/x-openboard-image`) OR an external browser tab (Chrome/Edge/Firefox
 * `text/html` `<img>` tag or `text/uri-list` direct image URL).
 */
export function extractDroppedWebImagePayload(
  dataTransfer: DataTransfer
): DroppedWebImagePayload | null {
  // 1. Native In-Canvas Smart Web Browser drag payload
  const customRaw = dataTransfer.getData(OPENBOARD_IMAGE_DRAG_MIME);
  if (customRaw) {
    try {
      const parsed = JSON.parse(customRaw) as Partial<DroppedWebImagePayload>;
      const validUrl =
        parsed.url && /^(https?:\/\/|data:image\/|\/api\/)/i.test(parsed.url)
          ? parsed.url
          : undefined;
      const validFallback =
        parsed.fallbackDataUrl && /^data:image\//i.test(parsed.fallbackDataUrl)
          ? parsed.fallbackDataUrl
          : undefined;
      if (validUrl || validFallback) {
        return {
          url: validUrl || validFallback!,
          fallbackDataUrl: validFallback,
          alt: parsed.alt?.trim() || 'Web image',
          width: parsed.width,
          height: parsed.height,
        };
      }
    } catch {
      // Fall through to standard MIME types
    }
  }

  // 2. Dragged image from an external Chrome/Edge/Firefox tab (text/html contains <img src="...">)
  const html = dataTransfer.getData('text/html');
  if (html) {
    const imgMatch = html.match(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
    if (imgMatch?.[1]) {
      const src = imgMatch[1]
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .trim();
      if (/^(https?:\/\/|data:image\/)/i.test(src)) {
        const altMatch = html.match(/<img\b[^>]*\balt=["']([^"']*)["']/i);
        return {
          url: src,
          alt: altMatch?.[1]?.trim() || 'Dropped web photo',
        };
      }
    }
  }

  // 3. Direct image URL in text/uri-list or text/plain
  const uriRaw =
    dataTransfer.getData('text/uri-list') || dataTransfer.getData('text/plain');
  if (uriRaw) {
    const candidate = uriRaw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#'));
    if (
      candidate &&
      (/^data:image\//i.test(candidate) ||
        (/^https?:\/\//i.test(candidate) &&
          /\.(png|jpe?g|webp|gif|svg|avif)(\?|#|$)/i.test(candidate)))
    ) {
      return {
        url: candidate,
        alt: candidate.split('/').pop()?.split('?')[0] || 'Web image',
      };
    }
  }

  return null;
}

/**
 * Checks whether an active DragEvent appears to carry an OS file or draggable web image.
 */
export function hasDroppableImageTypes(dataTransfer: DataTransfer): boolean {
  const types = Array.from(dataTransfer.types || []);
  return (
    types.includes('Files') ||
    types.includes(OPENBOARD_IMAGE_DRAG_MIME) ||
    types.includes('text/uri-list') ||
    types.includes('text/html')
  );
}

/**
 * Imports a remote web image (or data URL) into the board cleanly via backend asset
 * ingestion (preventing CORS taint so Crop Studio & PNG/SVG Export always work)
 * and creates a properly proportioned ImageObject at `worldCenter`.
 */
export async function createImageObjectFromUrl(options: {
  url: string;
  fallbackDataUrl?: string;
  alt?: string;
  fallbackWidth?: number;
  fallbackHeight?: number;
  worldCenter: Point;
  boardId?: string;
}): Promise<ImageObject> {
  let src = options.url;
  let assetId = createObjectId('asset');
  let importedRemotely = false;

  const isConnected =
    Boolean(options.boardId) &&
    useDashboardStore.getState().backendStatus === 'connected';
  const shareToken = useCollaborationStore.getState().shareToken;

  if (/^https?:\/\//i.test(options.url) && isConnected && options.boardId) {
    try {
      const imported = await apiClient.importBoardAssetFromUrl(
        options.boardId,
        options.url,
        options.alt,
        shareToken
      );
      src = shareToken
        ? `${imported.asset.url}?share=${encodeURIComponent(shareToken)}`
        : imported.asset.url;
      assetId = imported.asset.id;
      importedRemotely = true;
    } catch {
      // Fall back to captured Live Chromium pixel data if remote CDN rejects anonymous fetch
      if (options.fallbackDataUrl && /^data:image\//i.test(options.fallbackDataUrl)) {
        src = options.fallbackDataUrl;
      }
    }
  }

  // Persist large raster data URLs (e.g. Live Chromium screenshots/clips) as clean board assets
  if (
    !importedRemotely &&
    isConnected &&
    options.boardId &&
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(src) &&
    src.length >= 4096
  ) {
    const file = dataUrlToFile(src, options.alt?.trim() || 'live-web-image');
    if (file) {
      try {
        const uploaded = await apiClient.uploadBoardAsset(
          options.boardId,
          file,
          shareToken
        );
        src = shareToken
          ? `${uploaded.asset.url}?share=${encodeURIComponent(shareToken)}`
          : uploaded.asset.url;
        assetId = uploaded.asset.id;
      } catch {
        // Keep data URL fallback if upload fails
      }
    }
  }

  let naturalWidth = Math.max(1, Math.round(options.fallbackWidth || 420));
  let naturalHeight = Math.max(1, Math.round(options.fallbackHeight || 320));
  try {
    const measured = await measureImageDataUrl(src);
    naturalWidth = measured.naturalWidth;
    naturalHeight = measured.naturalHeight;
  } catch {
    if (
      options.fallbackDataUrl &&
      src !== options.fallbackDataUrl &&
      /^data:image\//i.test(options.fallbackDataUrl)
    ) {
      src = options.fallbackDataUrl;
      try {
        const measuredFallback = await measureImageDataUrl(src);
        naturalWidth = measuredFallback.naturalWidth;
        naturalHeight = measuredFallback.naturalHeight;
      } catch {
        // Keep fallback dimensions
      }
    }
  }

  const maxInitialSide = 360;
  const ratio = Math.min(1, maxInitialSide / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(48, Math.round(naturalWidth * ratio));
  const height = Math.max(48, Math.round(naturalHeight * ratio));
  const now = new Date().toISOString();

  return {
    id: createObjectId('img'),
    type: 'image',
    assetId,
    src,
    alt: options.alt?.trim() || 'Web image',
    naturalWidth,
    naturalHeight,
    x: Math.round(options.worldCenter.x - width / 2),
    y: Math.round(options.worldCenter.y - height / 2),
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    lockAspectRatio: true,
    groupId: null,
    frameId: null,
    isAnimated:
      /\.gif(\?|#|$)/i.test(options.url) || /^data:image\/gif/i.test(options.url),
    createdAt: now,
    updatedAt: now,
  };
}

export async function readImageFileAsObject(
  file: File,
  worldCenter: Point,
  boardId?: string
): Promise<ImageObject> {
  const localDataUrl = await readFileAsDataUrl(file);
  const { naturalWidth, naturalHeight } = await measureImageDataUrl(localDataUrl);

  let src = localDataUrl;
  let assetId = createObjectId('asset');

  if (boardId && useDashboardStore.getState().backendStatus === 'connected') {
    try {
      const shareToken = useCollaborationStore.getState().shareToken;
      const uploaded = await apiClient.uploadBoardAsset(boardId, file, shareToken);
      src = shareToken
        ? `${uploaded.asset.url}?share=${encodeURIComponent(shareToken)}`
        : uploaded.asset.url;
      assetId = uploaded.asset.id;
    } catch {
      // Keep local data URL fallback if upload fails
    }
  }

  const maxInitialSide = 360;
  const ratio = Math.min(1, maxInitialSide / Math.max(naturalWidth, naturalHeight));
  const width = Math.round(naturalWidth * ratio);
  const height = Math.round(naturalHeight * ratio);
  const now = new Date().toISOString();

  return {
    id: createObjectId('img'),
    type: 'image',
    assetId,
    src,
    alt: file.name || 'Uploaded image',
    naturalWidth,
    naturalHeight,
    x: Math.round(worldCenter.x - width / 2),
    y: Math.round(worldCenter.y - height / 2),
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex: 1,
    locked: false,
    lockAspectRatio: true,
    groupId: null,
    frameId: null,
    isAnimated:
      file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif'),
    createdAt: now,
    updatedAt: now,
  };
}
