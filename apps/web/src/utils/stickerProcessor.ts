export type StickerCutoutShape = 'original' | 'rounded' | 'circle' | 'badge';

export interface CustomStickerRenderOptions {
  shape: StickerCutoutShape;
  removeBackground: boolean;
  bgTolerance: number; // 10..90
  whiteBorder: boolean;
  borderWidth: number; // 0..18
  caption: string;
  captionColor?: string;
}

/**
 * Flood-fills solid background pixels starting from all 4 image corners
 * so photos/illustrations on solid white or colored backdrops become transparent stickers.
 */
function applyMagicBackgroundRemoval(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tolerance: number
): void {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Sample corner pixels to estimate background color
  const sampleCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const [sx, sy] of sampleCoords) {
    const idx = ((sy ?? 0) * width + (sx ?? 0)) * 4;
    if ((data[idx + 3] ?? 0) > 20) {
      rSum += data[idx] ?? 255;
      gSum += data[idx + 1] ?? 255;
      bSum += data[idx + 2] ?? 255;
      count += 1;
    }
  }
  if (count === 0) return; // Already transparent corners

  const bgR = rSum / count;
  const bgG = gSum / count;
  const bgB = bSum / count;
  const threshSq = tolerance * tolerance * 3;
  const softSq = (tolerance + 18) * (tolerance + 18) * 3;

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number) => {
    const p = y * width + x;
    if (!visited[p]) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++]!;
    const idx = p * 4;
    const a = data[idx + 3] ?? 0;
    if (a === 0) continue;

    const dr = (data[idx] ?? 0) - bgR;
    const dg = (data[idx + 1] ?? 0) - bgG;
    const db = (data[idx + 2] ?? 0) - bgB;
    const distSq = dr * dr + dg * dg + db * db;

    if (distSq <= threshSq) {
      data[idx + 3] = 0;
      const x = p % width;
      const y = (p - x) / width;
      if (x > 0) enqueue(x - 1, y);
      if (x < width - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < height - 1) enqueue(x, y + 1);
    } else if (distSq <= softSq) {
      // Soft anti-aliased edge feathering
      const ratio = (distSq - threshSq) / Math.max(1, softSq - threshSq);
      data[idx + 3] = Math.round(a * ratio);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function buildCutoutClipPath(
  ctx: CanvasRenderingContext2D,
  shape: StickerCutoutShape,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.beginPath();
  if (shape === 'circle') {
    const r = Math.min(w, h) / 2;
    ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
  } else if (shape === 'rounded') {
    const r = Math.min(w, h) * 0.2;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  } else if (shape === 'badge') {
    // 10-point soft scalloped badge silhouette
    const cx = x + w / 2;
    const cy = y + h / 2;
    const outerR = Math.min(w, h) * 0.5;
    const innerR = outerR * 0.86;
    const spikes = 12;
    for (let i = 0; i < spikes * 2; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

/**
 * Renders an uploaded image into a genuine die-cut PNG sticker with optional
 * magic background removal, cutout shape, contour white sticker outline, drop shadow, and caption!
 */
export function renderCustomStickerDataUrl(
  sourceImg: HTMLImageElement,
  options: CustomStickerRenderOptions
): { dataUrl: string; width: number; height: number } {
  const maxDim = 360;
  const pad = Math.max(22, (options.whiteBorder ? options.borderWidth : 0) + 16);
  const captionSpace = options.caption.trim() ? 38 : 0;
  const maxInner = maxDim - pad * 2;

  const srcW = Math.max(1, sourceImg.naturalWidth || sourceImg.width || 256);
  const srcH = Math.max(1, sourceImg.naturalHeight || sourceImg.height || 256);
  const isSquareCutout =
    options.shape === 'circle' || options.shape === 'badge';

  const targetInnerW = isSquareCutout ? maxInner : maxInner;
  const targetInnerH = isSquareCutout ? maxInner - captionSpace : maxInner - captionSpace;
  const scale = Math.min(targetInnerW / srcW, targetInnerH / srcH);
  const drawW = isSquareCutout
    ? Math.max(32, Math.round(Math.min(srcW, srcH) * (Math.min(targetInnerW, targetInnerH) / Math.min(srcW, srcH))))
    : Math.max(32, Math.round(srcW * scale));
  const drawH = isSquareCutout
    ? drawW
    : Math.max(32, Math.round(srcH * scale));

  // Tight canvas dimensions so portrait/landscape stickers aren't surrounded by extra empty side padding!
  const outW = Math.max(
    drawW + pad * 2,
    options.caption.trim() ? Math.min(maxDim, Math.max(drawW + pad * 2, 220)) : drawW + pad * 2
  );
  const outH = drawH + pad * 2 + captionSpace;
  const drawX = Math.round((outW - drawW) / 2);
  const drawY = Math.round(pad);

  // 1. Prepare cut & optionally background-removed subject on an offscreen canvas
  const subjectCanvas = document.createElement('canvas');
  subjectCanvas.width = outW;
  subjectCanvas.height = outH;
  const sCtx = subjectCanvas.getContext('2d');
  if (!sCtx) {
    return { dataUrl: sourceImg.src, width: Math.round(outW / 2), height: Math.round(outH / 2) };
  }

  sCtx.save();
  if (options.shape !== 'original') {
    buildCutoutClipPath(sCtx, options.shape, drawX, drawY, drawW, drawH);
    sCtx.clip();
  }
  if (isSquareCutout) {
    // Center-crop cover into circle/badge
    const coverScale = Math.max(drawW / srcW, drawH / srcH);
    const cw = srcW * coverScale;
    const ch = srcH * coverScale;
    sCtx.drawImage(
      sourceImg,
      drawX + (drawW - cw) / 2,
      drawY + (drawH - ch) / 2,
      cw,
      ch
    );
  } else {
    sCtx.drawImage(sourceImg, drawX, drawY, drawW, drawH);
  }
  sCtx.restore();

  if (options.removeBackground) {
    applyMagicBackgroundRemoval(sCtx, outW, outH, options.bgTolerance);
  }

  // 2. Final output canvas with contour-hugging die-cut white sticker border & soft shadow
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = outW;
  finalCanvas.height = outH;
  const fCtx = finalCanvas.getContext('2d');
  if (!fCtx) {
    return {
      dataUrl: subjectCanvas.toDataURL('image/png'),
      width: Math.round(outW / 2),
      height: Math.round(outH / 2),
    };
  }

  if (options.whiteBorder && options.borderWidth > 0) {
    // Create pure white silhouette of the subject
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = outW;
    maskCanvas.height = outH;
    const mCtx = maskCanvas.getContext('2d');
    if (mCtx) {
      mCtx.drawImage(subjectCanvas, 0, 0);
      mCtx.globalCompositeOperation = 'source-in';
      mCtx.fillStyle = '#ffffff';
      mCtx.fillRect(0, 0, outW, outH);

      const r = options.borderWidth;
      const steps = 20;
      fCtx.save();
      fCtx.shadowColor = 'rgba(15, 23, 42, 0.24)';
      fCtx.shadowBlur = 10;
      fCtx.shadowOffsetY = 4;
      for (let i = 0; i < steps; i += 1) {
        const theta = (Math.PI * 2 * i) / steps;
        fCtx.drawImage(
          maskCanvas,
          Math.cos(theta) * r,
          Math.sin(theta) * r
        );
      }
      fCtx.restore();

      for (let i = 0; i < steps; i += 1) {
        const theta = (Math.PI * 2 * i) / steps;
        fCtx.drawImage(
          maskCanvas,
          Math.cos(theta) * (r * 0.65),
          Math.sin(theta) * (r * 0.65)
        );
      }
    }
  } else {
    fCtx.save();
    fCtx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    fCtx.shadowBlur = 8;
    fCtx.shadowOffsetY = 3;
    fCtx.drawImage(subjectCanvas, 0, 0);
    fCtx.restore();
  }

  fCtx.drawImage(subjectCanvas, 0, 0);

  // 3. Optional bold sticker caption banner at bottom
  const caption = options.caption.trim();
  if (caption) {
    fCtx.save();
    fCtx.font = '900 26px Inter, Segoe UI, Arial, sans-serif';
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    fCtx.lineJoin = 'round';
    fCtx.strokeStyle = '#ffffff';
    fCtx.lineWidth = 10;
    const textY = outH - 22;
    fCtx.strokeText(caption.slice(0, 22), outW / 2, textY);
    fCtx.fillStyle = options.captionColor ?? '#1e1b4b';
    fCtx.fillText(caption.slice(0, 22), outW / 2, textY);
    fCtx.restore();
  }

  const displayScale = 180 / Math.max(outW, outH);
  return {
    dataUrl: finalCanvas.toDataURL('image/png'),
    width: Math.max(48, Math.round(outW * displayScale)),
    height: Math.max(48, Math.round(outH * displayScale)),
  };
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, body = ''] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] ?? 'image/png';
  const isBase64 = Boolean(header?.includes(';base64'));
  if (isBase64) {
    const bin = atob(body);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      arr[i] = bin.charCodeAt(i);
    }
    return new File([arr], filename, { type: mime });
  }
  const decoded = decodeURIComponent(body);
  return new File([decoded], filename, { type: mime });
}
