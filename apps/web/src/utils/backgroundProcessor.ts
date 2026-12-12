import type {
  BackgroundFitMode,
  CanvasBackgroundConfig,
  CanvasBackgroundImageMeta,
} from '@openboard/shared';
import { apiClient } from '../api/client';
import { useCollaborationStore } from '../store/collaborationStore';
import { useDashboardStore } from '../store/dashboardStore';

/**
 * Smart Canvas Background Rules & Normalization Engine.
 *
 * Enforces explicit format & quality guardrails on uploaded random photos,
 * extracts dominant color / luminance / visual busyness, builds seamless
 * 2x2 mirror tiles, and auto-tunes fit mode + blur + readability veil so any
 * random photo looks intentional, harmonious, and whiteboard-readable.
 */

export const BG_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const BG_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB max upload
export const BG_MAX_OUTPUT_SIDE = 1600; // Auto-normalized HD cap for silky 60fps
export const BG_MIN_RECOMMENDED_SIDE = 800;

export interface BackgroundPreset {
  id: string;
  name: string;
  category: 'gradient' | 'texture';
  description: string;
  previewCss: string;
  backgroundCss: string;
  baseColor: string;
  recommendedGrid: 'dots' | 'lines' | 'isometric' | 'cross' | 'none';
  isDarkThemeFriendly?: boolean;
  tileSizePx?: number;
}

function encodeSvgDataUri(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
}

const CORK_TEXTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
  <rect width="120" height="120" fill="#d9b991"/>
  <g fill="#b89162" opacity="0.35">
    <circle cx="14" cy="22" r="2.2"/><circle cx="48" cy="14" r="1.6"/><circle cx="88" cy="30" r="2.5"/>
    <circle cx="28" cy="64" r="1.8"/><circle cx="72" cy="54" r="2.1"/><circle cx="106" cy="76" r="1.9"/>
    <circle cx="18" cy="102" r="2.4"/><circle cx="58" cy="96" r="1.7"/><circle cx="96" cy="108" r="2.2"/>
  </g>
  <g fill="#f3dfc4" opacity="0.38">
    <circle cx="32" cy="36" r="1.8"/><circle cx="64" cy="24" r="1.4"/><circle cx="102" cy="18" r="1.9"/>
    <circle cx="10" cy="78" r="1.6"/><circle cx="52" cy="74" r="2.1"/><circle cx="84" cy="88" r="1.5"/>
  </g>
</svg>`);

const CRAFT_PAPER_TEXTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="#f5efe6"/>
  <path d="M0 24h96M0 48h96M0 72h96" stroke="#e4d8c5" stroke-width="0.6" opacity="0.55"/>
  <g fill="#c9b89e" opacity="0.3">
    <circle cx="12" cy="18" r="1.1"/><circle cx="44" cy="32" r="0.9"/><circle cx="78" cy="14" r="1.2"/>
    <circle cx="26" cy="62" r="1"/><circle cx="66" cy="74" r="1.1"/><circle cx="84" cy="86" r="0.9"/>
  </g>
</svg>`);

const CHALKBOARD_TEXTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
  <rect width="120" height="120" fill="#1e352f"/>
  <g fill="#ffffff" opacity="0.045">
    <ellipse cx="34" cy="40" rx="28" ry="12"/><ellipse cx="88" cy="84" rx="26" ry="10"/>
    <circle cx="20" cy="94" r="1.4"/><circle cx="72" cy="22" r="1.2"/><circle cx="104" cy="54" r="1.5"/>
  </g>
</svg>`);

const LINEN_TEXTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
  <rect width="40" height="40" fill="#f6f5f2"/>
  <path d="M0 10h40M0 30h40M10 0v40M30 0v40" stroke="#e2e0d8" stroke-width="0.7" opacity="0.6"/>
  <path d="M0 20h40M20 0v40" stroke="#eceae3" stroke-width="0.6" opacity="0.7"/>
</svg>`);

const TERRAZZO_TEXTURE = encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140">
  <rect width="140" height="140" fill="#f8f7f4"/>
  <polygon points="16,22 28,18 24,30" fill="#c7d2fe" opacity="0.65"/>
  <polygon points="88,16 102,24 92,34" fill="#fde68a" opacity="0.65"/>
  <polygon points="44,72 58,66 56,82" fill="#fbcfe8" opacity="0.6"/>
  <polygon points="112,84 126,78 122,96" fill="#a7f3d0" opacity="0.6"/>
  <polygon points="22,114 34,108 32,124" fill="#bae6fd" opacity="0.6"/>
  <polygon points="78,112 90,118 82,128" fill="#ddd6fe" opacity="0.6"/>
</svg>`);

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'aurora-mist',
    name: 'Aurora Mist',
    category: 'gradient',
    description: 'Gradasi lembut biru-lavender tenang untuk brainstorming',
    baseColor: '#eef2ff',
    previewCss: 'linear-gradient(135deg, #eef2ff 0%, #e0f2fe 50%, #f5f3ff 100%)',
    backgroundCss:
      'radial-gradient(circle at 18% 20%, rgba(165, 180, 252, 0.32), transparent 55%), radial-gradient(circle at 82% 78%, rgba(125, 211, 252, 0.28), transparent 55%), linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%)',
    recommendedGrid: 'dots',
  },
  {
    id: 'sunset-pastel',
    name: 'Sunset Pastel',
    category: 'gradient',
    description: 'Nuansa hangat peach & krem yang nyaman di mata',
    baseColor: '#fff7ed',
    previewCss: 'linear-gradient(135deg, #fff7ed 0%, #fce7f3 55%, #fef3c7 100%)',
    backgroundCss:
      'radial-gradient(circle at 20% 25%, rgba(253, 186, 116, 0.26), transparent 55%), radial-gradient(circle at 80% 75%, rgba(249, 168, 212, 0.24), transparent 55%), linear-gradient(135deg, #fffaf5 0%, #fdf2f8 100%)',
    recommendedGrid: 'dots',
  },
  {
    id: 'nordic-sage',
    name: 'Nordic Sage',
    category: 'gradient',
    description: 'Hijau sage lembut untuk sesi fokus & mind map',
    baseColor: '#f0fdf4',
    previewCss: 'linear-gradient(135deg, #f0fdf4 0%, #ecfeff 100%)',
    backgroundCss:
      'radial-gradient(circle at 25% 20%, rgba(134, 239, 172, 0.24), transparent 55%), radial-gradient(circle at 80% 80%, rgba(153, 246, 228, 0.24), transparent 55%), linear-gradient(135deg, #f4fbf7 0%, #eefaf9 100%)',
    recommendedGrid: 'cross',
  },
  {
    id: 'blueprint-pro',
    name: 'Blueprint Pro',
    category: 'gradient',
    description: 'Gaya cetak biru arsitektur & diagram teknis',
    baseColor: '#0c2340',
    previewCss: 'linear-gradient(135deg, #0f294a 0%, #163b66 100%)',
    backgroundCss:
      'radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.14), transparent 65%), linear-gradient(135deg, #0c2340 0%, #102e52 100%)',
    recommendedGrid: 'lines',
    isDarkThemeFriendly: true,
  },
  {
    id: 'midnight-studio',
    name: 'Midnight Studio',
    category: 'gradient',
    description: 'Gelap elegan dengan kilau indigo untuk presentasi',
    baseColor: '#0f172a',
    previewCss: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #111827 100%)',
    backgroundCss:
      'radial-gradient(circle at 22% 18%, rgba(99, 102, 241, 0.22), transparent 50%), radial-gradient(circle at 80% 82%, rgba(56, 189, 248, 0.16), transparent 50%), linear-gradient(135deg, #0b1120 0%, #171636 100%)',
    recommendedGrid: 'dots',
    isDarkThemeFriendly: true,
  },
  {
    id: 'lavender-cloud',
    name: 'Lavender Cloud',
    category: 'gradient',
    description: 'Ungu pastel lembut untuk moodboard & ide kreatif',
    baseColor: '#f5f3ff',
    previewCss: 'linear-gradient(135deg, #f5f3ff 0%, #fdf4ff 100%)',
    backgroundCss:
      'radial-gradient(circle at 75% 22%, rgba(216, 180, 254, 0.28), transparent 55%), linear-gradient(135deg, #faf8ff 0%, #fdf4ff 100%)',
    recommendedGrid: 'dots',
  },
  {
    id: 'craft-paper',
    name: 'Warm Craft Paper',
    category: 'texture',
    description: 'Tekstur kertas buku sketsa hangat tanpa sambungan',
    baseColor: '#f5efe6',
    previewCss: CRAFT_PAPER_TEXTURE,
    backgroundCss: CRAFT_PAPER_TEXTURE,
    recommendedGrid: 'none',
    tileSizePx: 96,
  },
  {
    id: 'linen-studio',
    name: 'Linen Studio',
    category: 'texture',
    description: 'Anyaman kain linen halus bergaya kanvas desain',
    baseColor: '#f6f5f2',
    previewCss: LINEN_TEXTURE,
    backgroundCss: LINEN_TEXTURE,
    recommendedGrid: 'none',
    tileSizePx: 40,
  },
  {
    id: 'corkboard',
    name: 'Pinboard Cork',
    category: 'texture',
    description: 'Papan gabus klasik untuk menempel sticky notes & foto',
    baseColor: '#d9b991',
    previewCss: CORK_TEXTURE,
    backgroundCss: CORK_TEXTURE,
    recommendedGrid: 'none',
    tileSizePx: 120,
  },
  {
    id: 'chalkboard',
    name: 'Green Chalkboard',
    category: 'texture',
    description: 'Papan tulis hijau tua klasik (cocok dengan teks/pen putih)',
    baseColor: '#1e352f',
    previewCss: CHALKBOARD_TEXTURE,
    backgroundCss: CHALKBOARD_TEXTURE,
    recommendedGrid: 'none',
    isDarkThemeFriendly: true,
    tileSizePx: 120,
  },
  {
    id: 'terrazzo-soft',
    name: 'Soft Terrazzo',
    category: 'texture',
    description: 'Pola terrazzo pastel minimalis yang tetap ramah dibaca',
    baseColor: '#f8f7f4',
    previewCss: TERRAZZO_TEXTURE,
    backgroundCss: TERRAZZO_TEXTURE,
    recommendedGrid: 'none',
    tileSizePx: 140,
  },
];

export function validateBackgroundFile(
  file: Pick<File, 'type' | 'size' | 'name'>
): { ok: true } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.toLowerCase();
  const isAllowedMime = (BG_ALLOWED_MIME_TYPES as readonly string[]).includes(mime);
  const isAllowedExt =
    ext.endsWith('.jpg') ||
    ext.endsWith('.jpeg') ||
    ext.endsWith('.png') ||
    ext.endsWith('.webp');

  if (!isAllowedMime && !isAllowedExt) {
    return {
      ok: false,
      error:
        'Format file tidak didukung. Gunakan gambar JPG, PNG, atau WebP agar latar belakang tetap tajam dan ringan.',
    };
  }

  if (file.size > BG_MAX_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Ukuran file terlalu besar (${mb} MB). Batas maksimal adalah 10 MB.`,
    };
  }

  return { ok: true };
}

/**
 * Pure heuristic helper that computes smart whiteboard-safe recommendations
 * from any photo's dimensions, luminance, and visual busyness.
 */
export function computeSmartBackgroundRecommendation(input: {
  width: number;
  height: number;
  avgLuminance: number;
  busynessScore: number;
}): {
  orientation: 'landscape' | 'portrait' | 'square';
  recommendedFitMode: BackgroundFitMode;
  recommendedBlurPx: number;
  recommendedVeilOpacity: number;
  recommendedSaturation: number;
  warnings: string[];
} {
  const ratio = input.height > 0 ? input.width / input.height : 1;
  const maxSide = Math.max(input.width, input.height);
  const orientation: 'landscape' | 'portrait' | 'square' =
    ratio < 0.85 ? 'portrait' : ratio > 1.18 ? 'landscape' : 'square';

  const warnings: string[] = [];
  let recommendedFitMode: BackgroundFitMode = 'smart-cover';
  let recommendedBlurPx = 3;
  let recommendedVeilOpacity = 0.5;
  let recommendedSaturation = 78;

  if (maxSide < BG_MIN_RECOMMENDED_SIDE) {
    warnings.push(
      `Resolusi foto kecil (${input.width}×${input.height}px) — blur lembut diaktifkan otomatis agar tidak terlihat pecah.`
    );
    recommendedBlurPx = 6;
  }

  if (orientation === 'portrait') {
    warnings.push(
      'Foto berorientasi Portrait — mode "Ambient Contain" disarankan otomatis agar foto utuh tidak terpotong aneh.'
    );
    recommendedFitMode = 'ambient-contain';
  } else if (ratio > 2.4) {
    warnings.push(
      'Foto sangat lebar (Panoramic) — mode "Smart Cover" diterapkan dengan focal center.'
    );
  }

  if (input.busynessScore >= 46) {
    warnings.push(
      'Foto memiliki kontras/detail ramai — lapisan peredam (Veil) & saturasi otomatis diseimbangkan supaya teks dan sticky note tetap jelas dibaca.'
    );
    recommendedVeilOpacity = 0.62;
    recommendedBlurPx = Math.max(recommendedBlurPx, 5);
    recommendedSaturation = 65;
  }

  return {
    orientation,
    recommendedFitMode,
    recommendedBlurPx,
    recommendedVeilOpacity,
    recommendedSaturation,
    warnings,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) reject(new Error('File gambar kosong.'));
      else resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('File gambar rusak atau format tidak didukung.'));
    img.src = src;
  });
}

function dataUrlToFile(dataUrl: string, name: string): File | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch?.[1] ?? 'image/jpeg';
    const bin = window.atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new File([bytes], name, { type: mime });
  } catch {
    return null;
  }
}

/**
 * Generates a 2x2 mirrored seamless tile from an image so infinite tiling
 * never shows harsh sharp seams between repeated edges.
 */
function buildSeamlessMirrorTileDataUrl(img: HTMLImageElement): string {
  const tileUnit = 320;
  const ratio =
    img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
  const uw = ratio >= 1 ? tileUnit : Math.max(160, Math.round(tileUnit * ratio));
  const uh = ratio >= 1 ? Math.max(160, Math.round(tileUnit / ratio)) : tileUnit;

  const canvas = document.createElement('canvas');
  canvas.width = uw * 2;
  canvas.height = uh * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Top-left (normal)
  ctx.drawImage(img, 0, 0, uw, uh);
  // Top-right (horizontally mirrored)
  ctx.save();
  ctx.translate(uw * 2, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, uw, uh);
  ctx.restore();
  // Bottom-left (vertically mirrored)
  ctx.save();
  ctx.translate(0, uh * 2);
  ctx.scale(1, -1);
  ctx.drawImage(img, 0, 0, uw, uh);
  ctx.restore();
  // Bottom-right (mirrored both axes)
  ctx.save();
  ctx.translate(uw * 2, uh * 2);
  ctx.scale(-1, -1);
  ctx.drawImage(img, 0, 0, uw, uh);
  ctx.restore();

  try {
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

/**
 * Full pipeline for processing an uploaded random photo into a clean,
 * optimized, whiteboard-safe `CanvasBackgroundConfig`.
 */
export async function processCustomBackgroundPhoto(
  file: File,
  options?: { boardId?: string }
): Promise<CanvasBackgroundConfig> {
  const check = validateBackgroundFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const originalWidth = Math.max(1, img.naturalWidth || 1280);
  const originalHeight = Math.max(1, img.naturalHeight || 720);

  // 1. Analyze dominant color, average luminance & visual busyness on fast 48x48 sample
  let dominantColor = '#e2e8f0';
  let avgLuminance = 180;
  let busynessScore = 30;
  let normalizedDataUrl = rawDataUrl;
  let mirrorTileDataUrl = '';

  try {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 48;
    sampleCanvas.height = 48;
    const sCtx = sampleCanvas.getContext('2d');
    if (sCtx && typeof sCtx.getImageData === 'function') {
      sCtx.drawImage(img, 0, 0, 48, 48);
      const { data } = sCtx.getImageData(0, 0, 48, 48);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let lumSum = 0;
      let lumSqSum = 0;
      const count = 48 * 48;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 200;
        const g = data[i + 1] ?? 200;
        const b = data[i + 2] ?? 200;
        rSum += r;
        gSum += g;
        bSum += b;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += lum;
        lumSqSum += lum * lum;
      }

      dominantColor = rgbToHex(rSum / count, gSum / count, bSum / count);
      avgLuminance = Math.round(lumSum / count);
      const variance = Math.max(0, lumSqSum / count - (lumSum / count) ** 2);
      busynessScore = Math.min(100, Math.round(Math.sqrt(variance)));
    }

    // 2. Downscale giant camera photos to <= 1600px HD & compress for smooth 60fps canvas
    const scale = Math.min(
      1,
      BG_MAX_OUTPUT_SIDE / Math.max(originalWidth, originalHeight)
    );
    const outW = Math.max(1, Math.round(originalWidth * scale));
    const outH = Math.max(1, Math.round(originalHeight * scale));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (outCtx) {
      outCtx.drawImage(img, 0, 0, outW, outH);
      const compressed = outCanvas.toDataURL('image/jpeg', 0.82);
      if (compressed && compressed.startsWith('data:image/')) {
        normalizedDataUrl = compressed;
      }
    }

    // 3. Build seamless 2x2 mirror tile ready for infinite mirror-tile mode
    mirrorTileDataUrl = buildSeamlessMirrorTileDataUrl(img);
  } catch {
    // Graceful jsdom fallback: keep rawDataUrl & safe defaults
  }

  // 4. Optional backend asset upload when online (keeps localStorage lean)
  let imageSrc = normalizedDataUrl;
  let mirrorTileSrc = mirrorTileDataUrl || normalizedDataUrl;

  if (
    options?.boardId &&
    useDashboardStore.getState().backendStatus === 'connected'
  ) {
    try {
      const shareToken = useCollaborationStore.getState().shareToken;
      const uploadFile =
        dataUrlToFile(
          normalizedDataUrl,
          `bg-${file.name.replace(/\.[^.]+$/, '')}.jpg`
        ) ?? file;
      const uploaded = await apiClient.uploadBoardAsset(
        options.boardId,
        uploadFile,
        shareToken
      );
      imageSrc = shareToken
        ? `${uploaded.asset.url}?share=${encodeURIComponent(shareToken)}`
        : uploaded.asset.url;

      if (mirrorTileDataUrl) {
        const tileFile = dataUrlToFile(mirrorTileDataUrl, 'bg-mirror-tile.jpg');
        if (tileFile) {
          const tileUp = await apiClient.uploadBoardAsset(
            options.boardId,
            tileFile,
            shareToken
          );
          mirrorTileSrc = shareToken
            ? `${tileUp.asset.url}?share=${encodeURIComponent(shareToken)}`
            : tileUp.asset.url;
        }
      }
    } catch {
      // Offline / guest fallback: keep compact local data URL
    }
  }

  const rec = computeSmartBackgroundRecommendation({
    width: originalWidth,
    height: originalHeight,
    avgLuminance,
    busynessScore,
  });

  const imageMeta: CanvasBackgroundImageMeta = {
    name: file.name || 'Custom Background',
    originalWidth,
    originalHeight,
    dominantColor,
    avgLuminance,
    busynessScore,
    orientation: rec.orientation,
    warnings: rec.warnings,
  };

  return {
    kind: 'image',
    color: dominantColor,
    imageSrc,
    mirrorTileSrc,
    imageMeta,
    fitMode: rec.recommendedFitMode,
    focalPoint: 'center',
    blurPx: rec.recommendedBlurPx,
    veilOpacity: rec.recommendedVeilOpacity,
    veilMode: 'auto',
    saturation: rec.recommendedSaturation,
    opacity: 0.92,
    tileScale: 1,
  };
}

/**
 * Validates, compresses (<= 800px), and optionally uploads an image to use as
 * a custom Text Box highlight background fill.
 */
export async function processTextHighlightImage(
  file: File,
  boardId?: string
): Promise<string> {
  const check = validateBackgroundFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const rawDataUrl = await readFileAsDataUrl(file);
  let outputDataUrl = rawDataUrl;

  try {
    const img = await loadImageElement(rawDataUrl);
    const maxSide = 800;
    const scale = Math.min(
      1,
      maxSide / Math.max(1, img.naturalWidth || 800, img.naturalHeight || 800)
    );
    const outW = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const outH = Math.max(1, Math.round((img.naturalHeight || 400) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, outW, outH);
      const compressed = canvas.toDataURL('image/jpeg', 0.84);
      if (compressed && compressed.startsWith('data:image/')) {
        outputDataUrl = compressed;
      }
    }
  } catch {
    // Keep original data URL in jsdom/fallback environments
  }

  if (boardId && useDashboardStore.getState().backendStatus === 'connected') {
    try {
      const shareToken = useCollaborationStore.getState().shareToken;
      const uploadFile =
        dataUrlToFile(outputDataUrl, `text-bg-${Date.now().toString(36)}.jpg`) ?? file;
      const uploaded = await apiClient.uploadBoardAsset(
        boardId,
        uploadFile,
        shareToken
      );
      return shareToken
        ? `${uploaded.asset.url}?share=${encodeURIComponent(shareToken)}`
        : uploaded.asset.url;
    } catch {
      // Offline / guest fallback
    }
  }

  return outputDataUrl;
}
