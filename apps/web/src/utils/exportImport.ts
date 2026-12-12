import {
  computeConnectorGeometry,
  findFrameContainedObjectIds,
  getObjectsBounds,
  isInteractiveFormatObject,
  offsetPolyline,
  resolveConnectorDash,
  resolveConnectorEndpoints,
  type ArrowheadKind,
  type BoardMetadata,
  type BoardObject,
  type Bounds,
  type ConnectorObject,
  type FrameObject,
  type GridStyle,
  type ImageObject,
  type InteractiveFormatObject,
  type Point,
  type ShapeObject,
  type StickyNoteObject,
  type TextObject,
} from '@openboard/shared';
import { getOpenBoardDesktopBridge } from './desktopBridge';
import {
  buildCropShapeSvgElement,
  sanitizeCropRect,
} from './imageCrop';
import {
  buildVariableStrokeOutline,
  computeFreehandArrowhead,
} from './smartInk';
import {
  resolveBorderDash,
  resolveImageFrameMetrics,
  resolveShadowConfig,
} from './surfaceStyle';
import { computeTextParagraphLayouts } from './textLayout';
import {
  deriveGradientCompanionColor,
  hasAnyListLine,
} from './textListHelper';

export interface ExportedBoardPayload {
  format: 'openboard-studio';
  schemaVersion: 1;
  exportedAt: string;
  board: {
    title: string;
    description: string;
    templateId: string;
  };
  objects: Record<string, BoardObject>;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeFileName(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'openboard-export'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Serialize full board metadata and all objects losslessly to JSON string.
 */
export function serializeBoardToJson(
  board: Pick<BoardMetadata, 'title' | 'description' | 'templateId'>,
  objects: Record<string, BoardObject>
): string {
  const payload: ExportedBoardPayload = {
    format: 'openboard-studio',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    board: {
      title: board.title,
      description: board.description,
      templateId: board.templateId,
    },
    objects,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validate and parse an imported OpenBoard JSON string cleanly.
 */
export function parseImportedBoardJson(rawText: string): {
  title?: string;
  description?: string;
  objects: Record<string, BoardObject>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object containing OpenBoard data.');
  }

  const record = parsed as Record<string, unknown>;
  const rawObjects = record.objects;
  if (!rawObjects || typeof rawObjects !== 'object' || Array.isArray(rawObjects)) {
    throw new Error('Missing valid "objects" map in imported JSON.');
  }

  const validTypes = new Set([
    'sticky',
    'text',
    'shape',
    'connector',
    'freehand',
    'image',
    'frame',
    'doc',
    'table',
    'kanban',
    'timeline',
    'matrix',
    'prototype',
    'engage',
    'talktrack',
    'flow_node',
    'browser',
    'video',
    'desktop_app',
  ]);
  const validated: Record<string, BoardObject> = {};

  for (const [key, candidate] of Object.entries(
    rawObjects as Record<string, unknown>
  )) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error(`Invalid object entry "${key}".`);
    }
    const obj = candidate as Record<string, unknown>;
    if (
      typeof obj.id !== 'string' ||
      typeof obj.type !== 'string' ||
      !validTypes.has(obj.type) ||
      typeof obj.x !== 'number' ||
      typeof obj.y !== 'number'
    ) {
      throw new Error(`Object "${key}" is missing required geometry or type fields.`);
    }
    validated[obj.id] = candidate as BoardObject;
  }

  const boardMeta =
    record.board && typeof record.board === 'object'
      ? (record.board as Record<string, unknown>)
      : null;

  return {
    title: typeof boardMeta?.title === 'string' ? boardMeta.title : undefined,
    description:
      typeof boardMeta?.description === 'string'
        ? boardMeta.description
        : undefined,
    objects: validated,
  };
}

export function downloadBoardJson(
  board: Pick<BoardMetadata, 'title' | 'description' | 'templateId'>,
  objects: Record<string, BoardObject>
): void {
  const json = serializeBoardToJson(board, objects);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFileName(board.title)}.openboard.json`);
}

function wrapLines(text: string, maxCharsPerLine: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (!para) {
      result.push('');
      continue;
    }
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > maxCharsPerLine && line) {
        result.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function renderSvgArrowhead(
  kind: ArrowheadKind,
  tip: Point,
  angle: number,
  color: string,
  strokeWidth: number,
  headScale = 1,
  customSvgPath?: string
): string {
  const scale = Math.max(0.5, Math.min(2.5, headScale));
  const deg = (angle * 180) / Math.PI;
  const safeColor = escapeXml(color);

  if (customSvgPath && customSvgPath.trim()) {
    const pathScale = Math.max(0.6, (strokeWidth / 2.25) * 0.85 * scale);
    return `<g transform="translate(${tip.x.toFixed(1)},${tip.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${pathScale.toFixed(2)})"><path d="${escapeXml(customSvgPath.trim())}" fill="${safeColor}" stroke="${safeColor}" stroke-width="1.2" stroke-linejoin="round" /></g>`;
  }

  if (kind === 'none') return '';

  const len = Math.max(11, strokeWidth * 4.5) * scale;
  const sw = Math.max(1.8, strokeWidth);

  if (kind === 'dot' || kind === 'hollow-dot') {
    const r = Math.max(4, strokeWidth * 1.9) * scale;
    const fill = kind === 'hollow-dot' ? '#ffffff' : safeColor;
    const swAttr = kind === 'hollow-dot' ? Math.max(2, sw).toFixed(1) : '1';
    return `<circle cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${safeColor}" stroke-width="${swAttr}" />`;
  }

  if (kind === 'bar') {
    const half = len * 0.62;
    const perp = angle + Math.PI / 2;
    return `<line x1="${(tip.x - half * Math.cos(perp)).toFixed(1)}" y1="${(tip.y - half * Math.sin(perp)).toFixed(1)}" x2="${(tip.x + half * Math.cos(perp)).toFixed(1)}" y2="${(tip.y + half * Math.sin(perp)).toFixed(1)}" stroke="${safeColor}" stroke-width="${Math.max(2.2, sw * 1.15).toFixed(1)}" stroke-linecap="round" />`;
  }

  if (kind === 'diamond' || kind === 'hollow-diamond') {
    const dLen = len * 1.15;
    const halfW = len * 0.44;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const midX = tip.x - (dLen / 2) * cos;
    const midY = tip.y - (dLen / 2) * sin;
    const tailX = tip.x - dLen * cos;
    const tailY = tip.y - dLen * sin;
    const pts = `${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${(midX - halfW * sin).toFixed(1)},${(midY + halfW * cos).toFixed(1)} ${tailX.toFixed(1)},${tailY.toFixed(1)} ${(midX + halfW * sin).toFixed(1)},${(midY - halfW * cos).toFixed(1)}`;
    const fill = kind === 'hollow-diamond' ? '#ffffff' : safeColor;
    return `<polygon points="${pts}" fill="${fill}" stroke="${safeColor}" stroke-width="${sw.toFixed(1)}" stroke-linejoin="round" />`;
  }

  if (kind === 'crows-foot') {
    const stemLen = len * 0.95;
    const baseX = tip.x - stemLen * Math.cos(angle);
    const baseY = tip.y - stemLen * Math.sin(angle);
    const lx = tip.x + len * 0.1 * Math.cos(angle) - len * 0.55 * Math.sin(angle);
    const ly = tip.y + len * 0.1 * Math.sin(angle) + len * 0.55 * Math.cos(angle);
    const rx = tip.x + len * 0.1 * Math.cos(angle) + len * 0.55 * Math.sin(angle);
    const ry = tip.y + len * 0.1 * Math.sin(angle) - len * 0.55 * Math.cos(angle);
    const barHalf = len * 0.36;
    const perp = angle + Math.PI / 2;
    return `<g><polyline points="${lx.toFixed(1)},${ly.toFixed(1)} ${baseX.toFixed(1)},${baseY.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}" fill="none" stroke="${safeColor}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" /><line x1="${baseX.toFixed(1)}" y1="${baseY.toFixed(1)}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="${safeColor}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" /><line x1="${(baseX - barHalf * Math.cos(perp)).toFixed(1)}" y1="${(baseY - barHalf * Math.sin(perp)).toFixed(1)}" x2="${(baseX + barHalf * Math.cos(perp)).toFixed(1)}" y2="${(baseY + barHalf * Math.sin(perp)).toFixed(1)}" stroke="${safeColor}" stroke-width="${Math.max(1.6, sw * 0.95).toFixed(1)}" stroke-linecap="round" /></g>`;
  }

  if (kind === 'stealth') {
    const spread = Math.PI / 7;
    const lx = tip.x - len * 1.15 * Math.cos(angle - spread);
    const ly = tip.y - len * 1.15 * Math.sin(angle - spread);
    const rx = tip.x - len * 1.15 * Math.cos(angle + spread);
    const ry = tip.y - len * 1.15 * Math.sin(angle + spread);
    const nx = tip.x - len * 0.72 * Math.cos(angle);
    const ny = tip.y - len * 0.72 * Math.sin(angle);
    const pts = `${lx.toFixed(1)},${ly.toFixed(1)} ${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)} ${nx.toFixed(1)},${ny.toFixed(1)}`;
    return `<polygon points="${pts}" fill="${safeColor}" />`;
  }

  const spread = Math.PI / 6.2;
  const lx = tip.x - len * Math.cos(angle - spread);
  const ly = tip.y - len * Math.sin(angle - spread);
  const rx = tip.x - len * Math.cos(angle + spread);
  const ry = tip.y - len * Math.sin(angle + spread);
  const pts = `${lx.toFixed(1)},${ly.toFixed(1)} ${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}`;
  if (kind === 'filled-arrow') {
    return `<polygon points="${pts}" fill="${safeColor}" />`;
  }
  return `<polyline points="${pts}" fill="none" stroke="${safeColor}" stroke-width="${Math.max(2, sw).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" />`;
}

function renderStickySvg(obj: StickyNoteObject): string {
  const style = obj.stickyStyle ?? 'classic';
  const isNeon = style === 'neon';
  const isGradient = style === 'gradient';
  const rx = obj.stickyShape === 'rounded' ? 18 : style === 'classic' ? 8 : 10;
  const fold = Math.min(20, obj.width * 0.14, obj.height * 0.14);
  const hasBadge = Boolean(obj.headerBadge?.trim());
  const topPad = hasBadge ? 38 : style === 'taped' ? 20 : 14;
  const textColor = isNeon ? '#f8fafc' : obj.textColor;
  const fontFamily = obj.fontFamily || 'Inter, sans-serif';
  const displayText = obj.text
    .replace(/^(\s*)\[\s?\]\s+/gm, '$1☐ ')
    .replace(/^(\s*)\[[xX]\]\s+/gm, '$1☑ ');
  const maxChars = Math.max(8, Math.floor((obj.width - 28) / (obj.fontSize * 0.56)));
  const lines = wrapLines(displayText, maxChars);
  const anchor =
    obj.textAlign === 'center' ? 'middle' : obj.textAlign === 'right' ? 'end' : 'start';
  const textX =
    obj.textAlign === 'center'
      ? obj.width / 2
      : obj.textAlign === 'right'
        ? obj.width - 14
        : 14;

  const tspans = lines
    .map(
      (line, idx) =>
        `<tspan x="${textX.toFixed(1)}" dy="${idx === 0 ? 0 : Math.round(obj.fontSize * 1.4)}">${escapeXml(line)}</tspan>`
    )
    .join('');

  const gradId = `stkgrad-${escapeXml(obj.id)}`;
  const defsSvg = isGradient
    ? `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${escapeXml(obj.fill)}"/><stop offset="100%" stop-color="${escapeXml(deriveGradientCompanionColor(obj.fill))}"/></linearGradient></defs>`
    : '';
  const cardFill = isNeon
    ? '#0f172a'
    : isGradient
      ? `url(#${gradId})`
      : escapeXml(obj.fill);
  const cardStroke = isNeon
    ? escapeXml(obj.fill)
    : style === 'glass'
      ? 'rgba(255,255,255,0.85)'
      : 'rgba(15,23,42,0.12)';

  const tapeSvg =
    style === 'taped'
      ? `<rect x="${(obj.width / 2 - 28).toFixed(1)}" y="-9" width="56" height="18" rx="2" fill="rgba(255,255,255,0.68)" stroke="rgba(148,163,184,0.32)" transform="rotate(-3 ${(obj.width / 2).toFixed(1)} 0)" />`
      : '';
  const neonTopBar = isNeon
    ? `<rect x="0" y="0" width="${obj.width}" height="5" rx="3" fill="${escapeXml(obj.fill)}" />`
    : '';
  const foldSvg =
    style === 'classic' && obj.stickyShape !== 'rounded'
      ? `<polygon points="${(obj.width - fold).toFixed(1)},${obj.height} ${obj.width},${(obj.height - fold).toFixed(1)} ${(obj.width - fold).toFixed(1)},${(obj.height - fold).toFixed(1)}" fill="rgba(15,23,42,0.09)" />`
      : '';
  const badgeSvg = hasBadge
    ? `<rect x="14" y="11" width="${Math.min(obj.width - 28, Math.max(54, obj.headerBadge!.trim().length * 7.2 + 18)).toFixed(1)}" height="20" rx="10" fill="${isNeon ? escapeXml(obj.fill) : 'rgba(15,23,42,0.1)'}" fill-opacity="${isNeon ? '0.25' : '1'}" /><text x="24" y="25" font-family="Inter, sans-serif" font-size="10.5" font-weight="700" fill="${isNeon ? escapeXml(obj.fill) : escapeXml(textColor)}">${escapeXml(obj.headerBadge!.trim())}</text>`
    : '';

  const reactionEntries = obj.reactions
    ? Object.entries(obj.reactions).filter(([, c]) => c > 0)
    : [];
  const tags = obj.tags?.filter(Boolean) ?? [];
  const footerLeft = [
    ...reactionEntries.map(([emoji, c]) => `${emoji} ${c}`),
    ...tags.slice(0, 3).map((t) => (t.startsWith('#') ? t : `#${t}`)),
  ].join('  ');
  const footerSvg =
    footerLeft || (obj.showAuthor && obj.authorName)
      ? `<line x1="14" y1="${(obj.height - 28).toFixed(1)}" x2="${(obj.width - 14).toFixed(1)}" y2="${(obj.height - 28).toFixed(1)}" stroke="${isNeon ? 'rgba(248,250,252,0.15)' : 'rgba(15,23,42,0.08)'}" />${footerLeft ? `<text x="14" y="${(obj.height - 12).toFixed(1)}" font-family="Inter, sans-serif" font-size="10" fill="${escapeXml(textColor)}" opacity="0.8">${escapeXml(footerLeft)}</text>` : ''}${obj.showAuthor && obj.authorName ? `<text x="${(obj.width - 14).toFixed(1)}" y="${(obj.height - 12).toFixed(1)}" font-family="Inter, sans-serif" font-size="10" font-style="italic" fill="${escapeXml(textColor)}" opacity="0.65" text-anchor="end">— ${escapeXml(obj.authorName)}</text>` : ''}`
      : '';

  return `
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">
      ${defsSvg}
      <rect width="${obj.width}" height="${obj.height}" rx="${rx}" fill="${cardFill}" fill-opacity="${style === 'glass' ? '0.78' : '1'}" stroke="${cardStroke}" stroke-width="${isNeon ? 2 : 1}" filter="url(#obs-shadow)" />
      ${neonTopBar}
      ${tapeSvg}
      ${foldSvg}
      ${badgeSvg}
      <text x="${textX.toFixed(1)}" y="${(topPad + obj.fontSize).toFixed(1)}" font-family="${escapeXml(fontFamily)}" font-size="${obj.fontSize}" font-weight="${obj.fontWeight ?? 'normal'}" font-style="${obj.fontStyle ?? 'normal'}" fill="${escapeXml(textColor)}" text-anchor="${anchor}">${tspans}</text>
      ${footerSvg}
    </g>`;
}

function renderTextSvg(obj: TextObject): string {
  const bgStyle = obj.backgroundStyle ?? 'solid';
  const bgColor =
    obj.backgroundColor && obj.backgroundColor !== 'transparent'
      ? obj.backgroundColor
      : undefined;
  const hasBg =
    bgStyle === 'image' ? Boolean(obj.backgroundImageSrc) : Boolean(bgColor);
  const bgOpacity = Math.max(0.1, Math.min(1, obj.backgroundOpacity ?? 1));
  const padding = hasBg ? (bgStyle === 'accent-bar' || bgStyle === 'pill' ? 14 : 8) : 4;
  const lineHeight = obj.lineHeight ?? 1.35;
  const maxChars = Math.max(8, Math.floor((obj.width - 8) / (obj.fontSize * 0.54)));
  const transformedText =
    obj.textTransform === 'uppercase'
      ? obj.text.toUpperCase()
      : obj.textTransform === 'lowercase'
        ? obj.text.toLowerCase()
        : obj.text;
  const lines = wrapLines(transformedText, maxChars);
  const anchor =
    obj.textAlign === 'center' ? 'middle' : obj.textAlign === 'right' ? 'end' : 'start';
  const textX =
    obj.textAlign === 'center'
      ? obj.width / 2
      : obj.textAlign === 'right'
        ? obj.width - padding
        : padding;

  const tspans = lines
    .map(
      (line, idx) =>
        `<tspan x="${textX.toFixed(1)}" dy="${idx === 0 ? 0 : Math.round(obj.fontSize * lineHeight)}">${escapeXml(line)}</tspan>`
    )
    .join('');

  const h = Math.max(32, obj.height);
  const borderWidth = Math.max(0, Math.min(20, obj.borderWidth ?? 0));
  const borderColor = borderWidth > 0 ? obj.borderColor || '#4f46e5' : undefined;
  const borderDash =
    borderWidth > 0 ? resolveBorderDash(obj.borderStyle, borderWidth) : undefined;
  const maxR = Math.min(obj.width, h) / 2;
  const defaultR =
    bgStyle === 'pill'
      ? Math.min(28, h / 2)
      : bgStyle === 'glass' || bgStyle === 'sticker'
        ? 14
        : bgStyle === 'gradient' || bgStyle === 'image'
          ? 12
          : bgStyle === 'outline'
            ? 10
            : 8;
  const rx =
    obj.cornerRadius !== undefined
      ? Math.max(0, Math.min(maxR, obj.cornerRadius))
      : defaultR;
  const shadow = resolveShadowConfig(obj, bgColor || '#6366f1');
  const shadowFilterId = shadow ? `tsh-${escapeXml(obj.id)}` : '';
  const shadowDefSvg = shadow
    ? `<defs><filter id="${shadowFilterId}" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="${shadow.offsetX}" dy="${shadow.offsetY}" stdDeviation="${(shadow.blur / 2).toFixed(1)}" flood-color="${escapeXml(shadow.color)}" flood-opacity="${shadow.opacity.toFixed(2)}" /></filter></defs>`
    : '';
  const shadowAttr = shadow ? ` filter="url(#${shadowFilterId})"` : '';

  let bgSvg = '';
  if (hasBg) {
    if (bgStyle === 'image' && obj.backgroundImageSrc) {
      const clipId = `tbg-${escapeXml(obj.id)}`;
      bgSvg = `<defs><clipPath id="${clipId}"><rect width="${obj.width}" height="${h}" rx="${rx}" /></clipPath></defs>
        <image href="${escapeXml(obj.backgroundImageSrc)}" width="${obj.width}" height="${h}" preserveAspectRatio="xMidYMid slice" opacity="${bgOpacity}" clip-path="url(#${clipId})"${shadowAttr} />
        <rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor ?? '#ffffff')}" opacity="${bgColor ? 0.34 : 0.24}" />`;
    } else if (bgColor) {
      if (bgStyle === 'pill') {
        bgSvg = `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor)}" opacity="${bgOpacity}"${shadowAttr} />`;
      } else if (bgStyle === 'outline') {
        bgSvg = `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor)}" fill-opacity="${(0.14 * bgOpacity).toFixed(2)}" stroke="${escapeXml(bgColor)}" stroke-width="2.5" stroke-opacity="${bgOpacity}"${shadowAttr} />`;
      } else if (bgStyle === 'accent-bar') {
        bgSvg = `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor)}" opacity="${(0.22 * bgOpacity).toFixed(2)}"${shadowAttr} /><rect width="5" height="${h}" rx="2" fill="${escapeXml(bgColor)}" opacity="${bgOpacity}" />`;
      } else if (bgStyle === 'gradient') {
        const gradId = `tgrad-${escapeXml(obj.id)}`;
        const stop2 = obj.backgroundSecondaryColor ?? bgColor;
        bgSvg = `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${escapeXml(bgColor)}"/><stop offset="100%" stop-color="${escapeXml(stop2)}"/></linearGradient></defs><rect width="${obj.width}" height="${h}" rx="${rx}" fill="url(#${gradId})" opacity="${bgOpacity}"${shadowAttr} />`;
      } else if (bgStyle === 'sticker') {
        bgSvg = `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor)}" stroke="#ffffff" stroke-width="4" opacity="${bgOpacity}" filter="url(#${shadowFilterId || 'obs-shadow'})" />`;
      } else {
        bgSvg = `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="${escapeXml(bgColor)}" opacity="${(bgStyle === 'glass' ? 0.44 : bgStyle === 'marker' ? 0.58 : 1) * bgOpacity}"${shadowAttr} />`;
      }
    }
  }
  const borderDashAttr = borderDash ? ` stroke-dasharray="${borderDash.join(' ')}"` : '';
  const borderSvg =
    borderWidth > 0 && borderColor
      ? `<rect width="${obj.width}" height="${h}" rx="${rx}" fill="none" stroke="${escapeXml(borderColor)}" stroke-width="${borderWidth}"${borderDashAttr}${!hasBg ? shadowAttr : ''} />`
      : '';
  const textShadowAttr = !hasBg && borderWidth === 0 ? shadowAttr : '';
  const decorationAttr =
    obj.textDecoration && obj.textDecoration !== 'none'
      ? ` text-decoration="${escapeXml(obj.textDecoration)}"`
      : '';
  const letterSpacingAttr =
    obj.letterSpacing && obj.letterSpacing !== 0
      ? ` letter-spacing="${obj.letterSpacing}px"`
      : '';

  let textBodySvg = `<text x="${textX.toFixed(1)}" y="${(8 + obj.fontSize).toFixed(1)}" font-family="${escapeXml(obj.fontFamily)}" font-size="${obj.fontSize}" font-weight="${obj.fontWeight}" font-style="${obj.fontStyle}"${decorationAttr}${letterSpacingAttr} fill="${escapeXml(obj.textColor)}" text-anchor="${anchor}">${tspans}</text>`;

  if (transformedText && hasAnyListLine(transformedText)) {
    const innerW = Math.max(24, obj.width - padding * 2);
    const { paragraphs } = computeTextParagraphLayouts({
      text: transformedText,
      innerWidth: innerW,
      fontSize: obj.fontSize,
      fontFamily: obj.fontFamily,
      fontWeight: obj.fontWeight,
      fontStyle: obj.fontStyle,
      lineHeight,
      letterSpacing: obj.letterSpacing ?? 0,
      baseX: padding,
      baseY: 8,
    });
    textBodySvg = paragraphs
      .map((p) => {
        const yBase = (p.y + obj.fontSize).toFixed(1);
        const itemMaxChars = Math.max(
          8,
          Math.floor(p.textWidth / (obj.fontSize * 0.54))
        );
        const wrapped = wrapLines(p.text, itemMaxChars);
        const itemTspans = wrapped
          .map(
            (ln, idx) =>
              `<tspan x="${p.textX.toFixed(1)}" dy="${idx === 0 ? 0 : Math.round(obj.fontSize * lineHeight)}">${escapeXml(ln)}</tspan>`
          )
          .join('');
        const markerSvg =
          p.isList && p.marker
            ? `<text x="${p.markerX.toFixed(1)}" y="${yBase}" font-family="${escapeXml(obj.fontFamily)}" font-size="${obj.fontSize}" font-weight="${obj.fontWeight}" font-style="${obj.fontStyle}" fill="${escapeXml(obj.textColor)}" opacity="0.85">${escapeXml(p.marker)}</text>`
            : '';
        return `${markerSvg}<text x="${p.textX.toFixed(1)}" y="${yBase}" font-family="${escapeXml(obj.fontFamily)}" font-size="${obj.fontSize}" font-weight="${obj.fontWeight}" font-style="${obj.fontStyle}"${decorationAttr}${letterSpacingAttr} fill="${escapeXml(obj.textColor)}">${itemTspans}</text>`;
      })
      .join('');
  }

  return `
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">
      ${shadowDefSvg}
      ${bgSvg}
      ${borderSvg}
      <g${textShadowAttr}>${textBodySvg}</g>
    </g>`;
}

function renderImageSvg(obj: ImageObject, href: string): string {
  const metrics = resolveImageFrameMetrics(obj, deriveGradientCompanionColor);
  const shadow = resolveShadowConfig(obj, metrics.bgColor || '#6366f1');
  const borderDash =
    metrics.borderWidth > 0
      ? resolveBorderDash(metrics.borderStyle, metrics.borderWidth)
      : undefined;
  const clipId = `imgclip-${escapeXml(obj.id)}`;
  const shadowId = shadow ? `imgsh-${escapeXml(obj.id)}` : '';
  const gradId = `imggrad-${escapeXml(obj.id)}`;

  const cropShape = obj.cropShape ?? 'rect';
  const hasPolygonOrCircleMask =
    cropShape === 'circle' || cropShape === 'diamond' || cropShape === 'hexagon';
  const effectiveOuterRadius =
    cropShape === 'rounded'
      ? Math.max(metrics.outerRadius, Math.round(Math.min(obj.width, obj.height) * 0.14))
      : metrics.outerRadius;
  const effectiveInnerRadius =
    cropShape === 'rounded'
      ? Math.max(
          metrics.innerRadius,
          Math.round(Math.min(metrics.innerW, metrics.innerH) * 0.14)
        )
      : metrics.innerRadius;

  const defs: string[] = [
    `<clipPath id="${clipId}">${buildCropShapeSvgElement(
      cropShape,
      metrics.innerX,
      metrics.innerY,
      metrics.innerW,
      metrics.innerH,
      effectiveInnerRadius
    )}</clipPath>`,
  ];
  if (shadow) {
    defs.push(
      `<filter id="${shadowId}" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="${shadow.offsetX}" dy="${shadow.offsetY}" stdDeviation="${(shadow.blur / 2).toFixed(1)}" flood-color="${escapeXml(shadow.color)}" flood-opacity="${shadow.opacity.toFixed(2)}" /></filter>`
    );
  }
  if (metrics.frameStyle === 'gradient' && metrics.bgColor && metrics.secondaryColor) {
    defs.push(
      `<linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${escapeXml(metrics.bgColor)}"/><stop offset="100%" stop-color="${escapeXml(metrics.secondaryColor)}"/></linearGradient>`
    );
  }

  const shadowAttr = shadow ? ` filter="url(#${shadowId})"` : '';
  let backdropSvg = '';
  if (metrics.hasBackdrop && metrics.bgColor) {
    if (metrics.frameStyle === 'gradient') {
      backdropSvg = `<rect width="${obj.width}" height="${obj.height}" rx="${effectiveOuterRadius}" fill="url(#${gradId})" opacity="${metrics.bgOpacity}"${shadowAttr} />`;
    } else if (metrics.frameStyle === 'outline') {
      backdropSvg = `<rect width="${obj.width}" height="${obj.height}" rx="${effectiveOuterRadius}" fill="${escapeXml(metrics.bgColor)}" fill-opacity="${(0.16 * metrics.bgOpacity).toFixed(2)}" stroke="${escapeXml(metrics.bgColor)}" stroke-width="2.5" stroke-opacity="${metrics.bgOpacity}"${shadowAttr} />`;
    } else if (metrics.frameStyle === 'polaroid' || metrics.frameStyle === 'sticker') {
      backdropSvg = `<rect width="${obj.width}" height="${obj.height}" rx="${effectiveOuterRadius}" fill="${escapeXml(metrics.bgColor)}" stroke="${metrics.frameStyle === 'sticker' ? '#ffffff' : 'rgba(15,23,42,0.1)'}" stroke-width="${metrics.frameStyle === 'sticker' ? 4 : 1}" opacity="${metrics.bgOpacity}" filter="url(#${shadowId || 'obs-shadow'})" />`;
    } else {
      backdropSvg = `<rect width="${obj.width}" height="${obj.height}" rx="${effectiveOuterRadius}" fill="${escapeXml(metrics.bgColor)}" opacity="${(metrics.frameStyle === 'glass' ? 0.48 : 1) * metrics.bgOpacity}"${shadowAttr} />`;
    }
  }

  const borderDashAttr = borderDash ? ` stroke-dasharray="${borderDash.join(' ')}"` : '';
  const borderSvg =
    metrics.borderWidth > 0 && metrics.borderColor
      ? hasPolygonOrCircleMask && !metrics.hasBackdrop
        ? buildCropShapeSvgElement(
            cropShape,
            metrics.innerX,
            metrics.innerY,
            metrics.innerW,
            metrics.innerH,
            0,
            ` fill="none" stroke="${escapeXml(metrics.borderColor)}" stroke-width="${metrics.borderWidth}"${borderDashAttr}${shadowAttr}`
          )
        : `<rect width="${obj.width}" height="${obj.height}" rx="${effectiveOuterRadius}" fill="none" stroke="${escapeXml(metrics.borderColor)}" stroke-width="${metrics.borderWidth}"${borderDashAttr}${!metrics.hasBackdrop ? shadowAttr : ''} />`
      : '';
  const imgShadowAttr = !metrics.hasBackdrop && metrics.borderWidth === 0 ? shadowAttr : '';

  const natW = Math.max(1, obj.naturalWidth || Math.round(obj.width));
  const natH = Math.max(1, obj.naturalHeight || Math.round(obj.height));
  const activeCrop = obj.crop ? sanitizeCropRect(obj.crop, natW, natH) : null;

  let imgX = metrics.innerX;
  let imgY = metrics.innerY;
  let imgW = metrics.innerW;
  let imgH = metrics.innerH;
  if (activeCrop) {
    const sx = metrics.innerW / activeCrop.width;
    const sy = metrics.innerH / activeCrop.height;
    imgX = metrics.innerX - activeCrop.x * sx;
    imgY = metrics.innerY - activeCrop.y * sy;
    imgW = natW * sx;
    imgH = natH * sy;
  }

  const cx = metrics.innerX + metrics.innerW / 2;
  const cy = metrics.innerY + metrics.innerH / 2;
  const flipAttr =
    obj.flipX || obj.flipY
      ? ` transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${obj.flipX ? -1 : 1},${obj.flipY ? -1 : 1}) translate(${(-cx).toFixed(1)},${(-cy).toFixed(1)})"`
      : '';

  return `
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">
      <defs>${defs.join('')}</defs>
      ${backdropSvg}
      <g${imgShadowAttr}><g clip-path="url(#${clipId})"><g${flipAttr}><image href="${escapeXml(href)}" x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" preserveAspectRatio="${activeCrop ? 'none' : 'xMidYMid slice'}" /></g></g></g>
      ${borderSvg}
    </g>`;
}

function renderShapeSvg(obj: ShapeObject): string {
  const w = Math.max(8, obj.width);
  const h = Math.max(4, obj.height);
  const fill = obj.fill === 'transparent' ? 'none' : escapeXml(obj.fill);
  const stroke = obj.strokeWidth > 0 ? escapeXml(obj.stroke) : 'none';
  let geom = '';

  switch (obj.shapeKind) {
    case 'rectangle':
      geom = `<rect width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" />`;
      break;
    case 'rounded-rectangle':
      geom = `<rect width="${w}" height="${h}" rx="${obj.cornerRadius ?? 14}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" />`;
      break;
    case 'circle': {
      const r = Math.min(w, h) / 2;
      geom = `<circle cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" />`;
      break;
    }
    case 'ellipse':
      geom = `<ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" />`;
      break;
    case 'triangle':
      geom = `<polygon points="${(w / 2).toFixed(1)},0 ${w},${h} 0,${h}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" stroke-linejoin="round" />`;
      break;
    case 'diamond':
      geom = `<polygon points="${(w / 2).toFixed(1)},0 ${w},${(h / 2).toFixed(1)} ${(w / 2).toFixed(1)},${h} 0,${(h / 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" stroke-linejoin="round" />`;
      break;
    case 'polygon': {
      const sides = Math.max(5, Math.min(10, obj.sides ?? 6));
      const pts: string[] = [];
      for (let i = 0; i < sides; i += 1) {
        const theta = (Math.PI * 2 * i) / sides - Math.PI / 2;
        const px = w / 2 + (w / 2) * Math.cos(theta);
        const py = h / 2 + (h / 2) * Math.sin(theta);
        pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
      }
      geom = `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${obj.strokeWidth}" stroke-linejoin="round" />`;
      break;
    }
    case 'line':
      geom = `<line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="${escapeXml(obj.stroke)}" stroke-width="${Math.max(2, obj.strokeWidth)}" stroke-linecap="round" />`;
      break;
    case 'arrow':
      geom = `
        <line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="${escapeXml(obj.stroke)}" stroke-width="${Math.max(2, obj.strokeWidth)}" stroke-linecap="round" />
        ${renderSvgArrowhead('filled-arrow', { x: w, y: h / 2 }, 0, obj.stroke, Math.max(2, obj.strokeWidth))}`;
      break;
  }

  let labelSvg = '';
  if (obj.text && obj.shapeKind !== 'line' && obj.shapeKind !== 'arrow') {
    const fontSize = obj.fontSize ?? 14;
    const lines = obj.text.split('\n');
    const totalH = lines.length * fontSize * 1.35;
    const startY = h / 2 - totalH / 2 + fontSize;
    const tspans = lines
      .map(
        (line, idx) =>
          `<tspan x="${(w / 2).toFixed(1)}" dy="${idx === 0 ? 0 : Math.round(fontSize * 1.35)}">${escapeXml(line)}</tspan>`
      )
      .join('');
    labelSvg = `<text x="${(w / 2).toFixed(1)}" y="${startY.toFixed(1)}" font-family="Inter, sans-serif" font-size="${fontSize}" font-weight="500" fill="${escapeXml(obj.textColor ?? '#0f172a')}" text-anchor="middle">${tspans}</text>`;
  }

  return `
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">
      ${geom}
      ${labelSvg}
    </g>`;
}

function renderConnectorSvg(
  conn: ConnectorObject,
  objects: Record<string, BoardObject>
): string {
  const resolved = resolveConnectorEndpoints(conn, objects);
  const geom = computeConnectorGeometry(resolved, conn.connectorKind, {
    controlPoint: conn.controlPoint,
    curveStrength: conn.curveStrength,
  });

  const formatFlatPoints = (flat: number[]): string => {
    const out: string[] = [];
    for (let i = 0; i < flat.length - 1; i += 2) {
      out.push(`${(flat[i] ?? 0).toFixed(1)},${(flat[i + 1] ?? 0).toFixed(1)}`);
    }
    return out.join(' ');
  };

  const dash = resolveConnectorDash(conn.lineStyle, conn.strokeWidth, conn.customDash);
  const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : '';
  const isDouble = conn.connectorKind === 'double';
  const doubleGap = Math.max(2.5, conn.doubleGap ?? conn.strokeWidth * 1.4 + 2);
  const railWidth = isDouble ? Math.max(1.5, conn.strokeWidth * 0.8) : conn.strokeWidth;
  const safeStroke = escapeXml(conn.stroke);

  const linesSvg = isDouble
    ? `
      <polyline points="${formatFlatPoints(offsetPolyline(geom.points, doubleGap / 2))}" fill="none" stroke="${safeStroke}" stroke-width="${railWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${formatFlatPoints(offsetPolyline(geom.points, -doubleGap / 2))}" fill="none" stroke="${safeStroke}" stroke-width="${railWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />`
    : `<polyline points="${formatFlatPoints(geom.points)}" fill="none" stroke="${safeStroke}" stroke-width="${railWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />`;

  let labelSvg = '';
  if (conn.label?.trim()) {
    const w = Math.max(44, conn.label.length * 7.2 + 18);
    const ls = conn.labelStyle ?? 'pill';
    const rectSvg =
      ls === 'solid'
        ? `<rect x="${(-w / 2).toFixed(1)}" y="-12" width="${w.toFixed(1)}" height="24" rx="12" fill="${safeStroke}" />`
        : ls === 'plain'
          ? `<rect x="${(-w / 2).toFixed(1)}" y="-11" width="${w.toFixed(1)}" height="22" rx="6" fill="rgba(248,250,252,0.88)" />`
          : `<rect x="${(-w / 2).toFixed(1)}" y="-12" width="${w.toFixed(1)}" height="24" rx="12" fill="#ffffff" stroke="${safeStroke}" stroke-width="1.25" />`;
    const textFill = ls === 'solid' ? '#ffffff' : '#1e293b';
    labelSvg = `
      <g transform="translate(${geom.midpoint.x.toFixed(1)},${geom.midpoint.y.toFixed(1)})">
        ${rectSvg}
        <text x="0" y="4" font-family="Inter, sans-serif" font-size="11" font-weight="600" fill="${textFill}" text-anchor="middle">${escapeXml(conn.label)}</text>
      </g>`;
  }

  return `
    <g opacity="${conn.opacity}">
      ${linesSvg}
      ${renderSvgArrowhead(conn.startArrow, resolved.start, geom.startAngle, conn.stroke, conn.strokeWidth, conn.headScale, conn.customStartSvgPath)}
      ${renderSvgArrowhead(conn.endArrow, resolved.end, geom.endAngle, conn.stroke, conn.strokeWidth, conn.headScale, conn.customEndSvgPath)}
      ${labelSvg}
    </g>`;
}

function renderInteractiveFormatSvg(obj: InteractiveFormatObject): string {
  const accentMap: Record<InteractiveFormatObject['type'], string> = {
    doc: '#4f46e5',
    table: '#10b981',
    kanban: '#0ea5e9',
    timeline: '#8b5cf6',
    matrix: '#f59e0b',
    prototype: '#ec4899',
    engage: '#d946ef',
    talktrack: '#06b6d4',
    flow_node: '#4f46e5',
    browser: '#0ea5e9',
    video: '#f43f5e',
    desktop_app: '#8b5cf6',
  };
  const accent =
    obj.type === 'doc' ? obj.accentColor || accentMap.doc : accentMap[obj.type];
  const lines: string[] = [];

  if (obj.type === 'doc') {
    for (const rawLine of obj.content.split('\n').slice(0, 12)) {
      if (rawLine.trim()) lines.push(rawLine.trim().slice(0, 64));
    }
  } else if (
    obj.type === 'table' ||
    obj.type === 'kanban' ||
    obj.type === 'timeline'
  ) {
    for (const rec of obj.records.slice(0, 10)) {
      lines.push(
        `[${rec.status.toUpperCase()}] ${rec.title} — ${rec.assignee} (${rec.dueDate})`
      );
    }
  } else if (obj.type === 'matrix') {
    lines.push(`Rows: ${obj.rows.join(' / ')}  |  Cols: ${obj.cols.join(' / ')}`);
    for (const [key, notes] of Object.entries(obj.cellNotes).slice(0, 8)) {
      if (notes.length > 0) {
        lines.push(`• (${key}): ${notes.slice(0, 2).join('; ')}`);
      }
    }
  } else if (obj.type === 'prototype') {
    lines.push(
      `Device: ${obj.device.toUpperCase()} · ${obj.screens.length} interactive screens`
    );
    for (const scr of obj.screens.slice(0, 8)) {
      lines.push(`• ${scr.name} (${scr.elements.length} elements)`);
    }
  } else if (obj.type === 'engage') {
    lines.push(`Activity: ${obj.activityKind.toUpperCase()}`);
    if (obj.activityKind === 'poll') {
      lines.push(obj.poll.question);
      for (const opt of obj.poll.options.slice(0, 6)) {
        lines.push(`• ${opt.label} (${opt.voterIds.length} votes)`);
      }
    } else if (obj.activityKind === 'spinner') {
      lines.push(`Segments: ${obj.spinner.items.join(', ')}`);
      if (obj.spinner.lastWinner) lines.push(`Winner: ${obj.spinner.lastWinner}`);
    } else {
      lines.push(`${obj.quiz.questions.length} quiz questions`);
    }
  } else if (obj.type === 'talktrack') {
    lines.push(`Host: ${obj.authorName} · ${obj.chapters.length} chapters`);
    lines.push(obj.description.slice(0, 68));
    for (const ch of obj.chapters.slice(0, 6)) {
      lines.push(`• [${ch.timestampSec}s] ${ch.label}`);
    }
  } else if (obj.type === 'flow_node') {
    lines.push(`Output: ${obj.outputFormat.toUpperCase()} · Engine: ${obj.providerMode}`);
    lines.push(obj.prompt.slice(0, 68));
    if (obj.lastSummary) lines.push(`Result: ${obj.lastSummary.slice(0, 68)}`);
  } else if (obj.type === 'browser') {
    lines.push(`URL: ${obj.url.slice(0, 68)}`);
    lines.push(`Mode: ${obj.viewMode.toUpperCase()}`);
    if (obj.searchQuery) lines.push(`Search: ${obj.searchQuery.slice(0, 60)}`);
  } else if (obj.type === 'video') {
    lines.push(`Source: ${obj.sourceKind.toUpperCase()} · ${obj.src ? obj.src.slice(0, 56) : 'Empty'}`);
    for (const mark of (obj.bookmarks ?? []).slice(0, 6)) {
      const m = Math.floor(mark.timeSec / 60);
      const s = Math.floor(mark.timeSec % 60).toString().padStart(2, '0');
      lines.push(`• [${m}:${s}] ${mark.label}`);
    }
  } else if (obj.type === 'desktop_app') {
    lines.push(
      `App: ${obj.processName || 'Windows Desktop App'} · Mode: ${obj.displayMode.toUpperCase()}`
    );
    if (obj.windowTitle) lines.push(obj.windowTitle.slice(0, 68));
  }

  const bodyLines = lines
    .map(
      (line, idx) =>
        `<text x="16" y="${(68 + idx * 20).toFixed(1)}" font-family="Inter, sans-serif" font-size="12" fill="#334155">${escapeXml(line)}</text>`
    )
    .join('\n');

  return `
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)})" opacity="${obj.opacity}">
      <rect width="${obj.width}" height="${obj.height}" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.25" filter="url(#obs-shadow)" />
      <rect width="${obj.width}" height="6" rx="3" fill="${escapeXml(accent)}" />
      <rect x="0" y="6" width="${obj.width}" height="34" fill="#f8fafc" />
      <line x1="0" y1="40" x2="${obj.width}" y2="40" stroke="#e2e8f0" stroke-width="1" />
      <text x="16" y="28" font-family="Inter, sans-serif" font-size="13" font-weight="700" fill="#0f172a">${escapeXml(obj.title)}</text>
      <text x="${Math.max(80, obj.width - 16).toFixed(1)}" y="28" font-family="Inter, sans-serif" font-size="10" font-weight="700" fill="${escapeXml(accent)}" text-anchor="end">${obj.type.toUpperCase()}</text>
      ${bodyLines}
    </g>`;
}

export type ExportScope =
  | 'all'
  | 'selection'
  | 'layers'
  | 'frame'
  | 'frames-pdf';

export type ExportFormat =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'svg'
  | 'pdf'
  | 'markdown'
  | 'json';

export type ExportBackgroundMode = 'transparent' | 'canvas' | 'solid';

export interface ExportSvgOptions {
  includeBackground?: boolean;
  backgroundColor?: string;
  backgroundGradient?: { start: string; end: string; angleDeg?: number } | null;
  includeGrid?: boolean;
  gridStyle?: GridStyle;
  gridSize?: number;
  gridColor?: string;
  padding?: number;
  fixedBounds?: Bounds | null;
  includeHidden?: boolean;
  inlinedImages?: Record<string, string>;
}

export interface ExportRasterOptions extends ExportSvgOptions {
  scale?: 1 | 2 | 3 | 4;
  format?: 'png' | 'jpeg' | 'webp';
  quality?: number;
  fileNameSuffix?: string;
}

export interface ResolveExportObjectsOptions {
  scope: ExportScope;
  selectedIds?: string[];
  layerIds?: string[];
  frameId?: string | null;
  excludeBrowsers?: boolean;
  includeHidden?: boolean;
}

/**
 * Resolves the exact subset of board objects to export for a given scope
 * (entire board, selection, custom layers checklist, or single frame),
 * automatically pulling in frame children and connectors linking exported items.
 */
export function resolveExportObjects(
  allObjects: Record<string, BoardObject>,
  options: ResolveExportObjectsOptions
): {
  objects: Record<string, BoardObject>;
  list: BoardObject[];
  frameBounds?: Bounds;
  scopeLabel?: string;
} {
  const includeHidden = Boolean(options.includeHidden);
  const excludeBrowsers = Boolean(options.excludeBrowsers);

  if (options.scope === 'all') {
    const out: Record<string, BoardObject> = {};
    for (const obj of Object.values(allObjects)) {
      if (!includeHidden && obj.hidden) continue;
      if (excludeBrowsers && obj.type === 'browser') continue;
      out[obj.id] = obj;
    }
    return { objects: out, list: Object.values(out) };
  }

  if (options.scope === 'frame') {
    const frame = options.frameId ? allObjects[options.frameId] : undefined;
    if (!frame || frame.type !== 'frame') {
      return { objects: {}, list: [] };
    }
    const idSet = new Set<string>([frame.id]);
    for (const cid of findFrameContainedObjectIds(frame, allObjects)) {
      const child = allObjects[cid];
      if (!child) continue;
      if (!includeHidden && child.hidden) continue;
      if (excludeBrowsers && child.type === 'browser') continue;
      idSet.add(cid);
    }
    // Pull in connectors whose endpoints belong inside this frame
    for (const obj of Object.values(allObjects)) {
      if (obj.type !== 'connector') continue;
      if (!includeHidden && obj.hidden) continue;
      const startIn = !obj.start.objectId || idSet.has(obj.start.objectId);
      const endIn = !obj.end.objectId || idSet.has(obj.end.objectId);
      if (
        (obj.start.objectId && idSet.has(obj.start.objectId) && endIn) ||
        (obj.end.objectId && idSet.has(obj.end.objectId) && startIn)
      ) {
        idSet.add(obj.id);
      }
    }
    const out: Record<string, BoardObject> = {};
    for (const id of idSet) {
      const o = allObjects[id];
      if (o) out[id] = o;
    }
    return {
      objects: out,
      list: Object.values(out),
      frameBounds: {
        minX: frame.x,
        minY: frame.y,
        maxX: frame.x + frame.width,
        maxY: frame.y + frame.height,
      },
      scopeLabel: frame.title || 'frame',
    };
  }

  const seedIds =
    options.scope === 'selection'
      ? options.selectedIds ?? []
      : options.scope === 'layers'
        ? options.layerIds ?? []
        : [];

  const idSet = new Set<string>();
  for (const id of seedIds) {
    const obj = allObjects[id];
    if (!obj) continue;
    if (options.scope === 'selection' && !includeHidden && obj.hidden) continue;
    idSet.add(id);
    if (obj.type === 'frame') {
      for (const cid of findFrameContainedObjectIds(obj, allObjects)) {
        const child = allObjects[cid];
        if (!child) continue;
        if (!includeHidden && child.hidden) continue;
        if (excludeBrowsers && child.type === 'browser') continue;
        idSet.add(cid);
      }
    }
  }

  // Automatically include connectors that bridge two included objects
  for (const obj of Object.values(allObjects)) {
    if (obj.type !== 'connector') continue;
    if (!includeHidden && obj.hidden) continue;
    if (
      obj.start.objectId &&
      obj.end.objectId &&
      idSet.has(obj.start.objectId) &&
      idSet.has(obj.end.objectId)
    ) {
      idSet.add(obj.id);
    }
  }

  const out: Record<string, BoardObject> = {};
  for (const id of idSet) {
    const o = allObjects[id];
    if (o) out[id] = o;
  }
  return {
    objects: out,
    list: Object.values(out),
    scopeLabel: options.scope === 'selection' ? 'selection' : 'layers',
  };
}

function buildExportGridSvg(params: {
  gridStyle?: GridStyle;
  gridSize?: number;
  gridColor?: string;
  viewX: number;
  viewY: number;
  width: number;
  height: number;
}): { defs: string; rect: string } {
  const style = params.gridStyle ?? 'dots';
  if (style === 'none') return { defs: '', rect: '' };
  const step = Math.max(12, Math.min(128, Math.round(params.gridSize ?? 24)));
  const color = escapeXml(params.gridColor ?? 'rgba(148, 163, 184, 0.25)');
  let patternBody = '';

  if (style === 'dots') {
    patternBody = `<circle cx="${(step / 2).toFixed(1)}" cy="${(step / 2).toFixed(1)}" r="1.25" fill="${color}" />`;
  } else if (style === 'cross') {
    const c = step / 2;
    patternBody = `<path d="M ${(c - 3).toFixed(1)} ${c.toFixed(1)} L ${(c + 3).toFixed(1)} ${c.toFixed(1)} M ${c.toFixed(1)} ${(c - 3).toFixed(1)} L ${c.toFixed(1)} ${(c + 3).toFixed(1)}" stroke="${color}" stroke-width="1" stroke-linecap="round" />`;
  } else {
    patternBody = `<path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${color}" stroke-width="1" />`;
  }

  return {
    defs: `<pattern id="obs-export-grid" width="${step}" height="${step}" patternUnits="userSpaceOnUse">${patternBody}</pattern>`,
    rect: `<rect x="${params.viewX}" y="${params.viewY}" width="${params.width}" height="${params.height}" fill="url(#obs-export-grid)" />`,
  };
}

/**
 * Generate a clean, standalone vector SVG string of board objects (full board,
 * selection, custom layers, or exact frame slide).
 */
export function generateBoardSvg(
  objects: Record<string, BoardObject>,
  options: ExportSvgOptions = {}
): { svg: string; width: number; height: number } {
  const includeHidden = Boolean(options.includeHidden);
  const list = Object.values(objects)
    .filter((o) => includeHidden || !o.hidden)
    .sort((a, b) => {
      if (a.type === 'frame' && b.type !== 'frame') return -1;
      if (a.type !== 'frame' && b.type === 'frame') return 1;
      return a.zIndex - b.zIndex;
    });
  const padding = options.padding ?? 48;
  const hasObjects = list.length > 0;
  const hasFrames = !options.fixedBounds && list.some((o) => o.type === 'frame');
  const extraTop = hasFrames ? 28 : 0;

  const bounds = options.fixedBounds ??
    getObjectsBounds(list, objects) ?? {
      minX: -400,
      minY: -250,
      maxX: 400,
      maxY: 250,
    };

  const viewX = Math.floor(bounds.minX - padding);
  const viewY = Math.floor(bounds.minY - padding - extraTop);
  const width = Math.max(
    hasObjects ? 16 : 320,
    Math.ceil(bounds.maxX - bounds.minX + padding * 2)
  );
  const height = Math.max(
    hasObjects ? 16 : 240,
    Math.ceil(bounds.maxY - bounds.minY + padding * 2 + extraTop)
  );
  const bgColor = options.backgroundColor ?? '#f8fafc';

  const bodyParts: string[] = [];
  for (const obj of list) {
    if (obj.type === 'frame') {
      const label = escapeXml(obj.title || 'Frame');
      const badgeW = Math.min(
        Math.max(88, (obj.title || 'Frame').length * 7.8 + 22),
        Math.max(120, obj.width)
      );
      const frameLabelSvg = options.fixedBounds
        ? ''
        : `<rect x="0" y="-28" width="${badgeW.toFixed(1)}" height="22" rx="6" fill="#e2e8f0" />
      <text x="10" y="-13" font-family="Inter, sans-serif" font-size="12" font-weight="700" fill="#334155">${label}</text>`;
      bodyParts.push(`
    <g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">
      <rect width="${obj.width}" height="${obj.height}" rx="12" fill="${escapeXml(obj.fill)}" stroke="${escapeXml(obj.stroke)}" stroke-width="1.5" />
      ${frameLabelSvg}
    </g>`);
    } else if (obj.type === 'sticky') {
      bodyParts.push(renderStickySvg(obj));
    } else if (obj.type === 'text') {
      bodyParts.push(renderTextSvg(obj));
    } else if (obj.type === 'shape') {
      bodyParts.push(renderShapeSvg(obj));
    } else if (obj.type === 'connector') {
      bodyParts.push(renderConnectorSvg(obj, objects));
    } else if (obj.type === 'freehand' && obj.points.length >= 2) {
      const pts: string[] = [];
      for (let i = 0; i < obj.points.length - 1; i += 2) {
        pts.push(
          `${(obj.points[i] ?? 0).toFixed(1)},${(obj.points[i + 1] ?? 0).toFixed(1)}`
        );
      }
      const isVariable = obj.mode === 'calligraphy' || Boolean(obj.tapered);
      const isNeon = obj.mode === 'neon';
      const strokeOpacity =
        obj.mode === 'highlighter' ? 0.38 : obj.mode === 'marker' ? 0.86 : 1;
      const effectiveDash =
        obj.mode === 'dashed'
          ? obj.strokeStyle && obj.strokeStyle !== 'solid'
            ? obj.strokeStyle
            : 'dashed'
          : obj.strokeStyle;
      const dashArr =
        effectiveDash && effectiveDash !== 'solid'
          ? resolveBorderDash(effectiveDash, obj.strokeWidth)
          : undefined;
      const dashAttr = dashArr ? ` stroke-dasharray="${dashArr.join(' ')}"` : '';

      let strokeSvg = '';
      if (isVariable) {
        const outline =
          obj.outlinePoints && obj.outlinePoints.length >= 6
            ? obj.outlinePoints
            : buildVariableStrokeOutline(
                obj.points,
                obj.strokeWidth,
                obj.mode === 'calligraphy' ? 'calligraphy' : 'tapered'
              );
        const polyPts: string[] = [];
        for (let i = 0; i < outline.length - 1; i += 2) {
          polyPts.push(
            `${(outline[i] ?? 0).toFixed(1)},${(outline[i + 1] ?? 0).toFixed(1)}`
          );
        }
        strokeSvg = `<polygon points="${polyPts.join(' ')}" fill="${escapeXml(obj.stroke)}" fill-opacity="${strokeOpacity}" />`;
      } else if (isNeon) {
        const glowId = `nglow-${escapeXml(obj.id)}`;
        const glowColor = escapeXml(obj.glowColor || obj.stroke);
        strokeSvg = `<defs><filter id="${glowId}" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="0" stdDeviation="${Math.max(4, obj.strokeWidth).toFixed(1)}" flood-color="${glowColor}" flood-opacity="0.95" /></filter></defs><polyline points="${pts.join(' ')}" fill="none" stroke="${glowColor}" stroke-width="${obj.strokeWidth + 4}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" filter="url(#${glowId})" /><polyline points="${pts.join(' ')}" fill="none" stroke="#ffffff" stroke-width="${Math.max(1.25, obj.strokeWidth * 0.42).toFixed(1)}"${dashAttr} stroke-linecap="round" stroke-linejoin="round" />`;
      } else {
        const sw =
          obj.mode === 'marker' ? Math.max(4, obj.strokeWidth * 1.25) : obj.strokeWidth;
        strokeSvg = `<polyline points="${pts.join(' ')}" fill="none" stroke="${escapeXml(obj.stroke)}" stroke-width="${sw}"${dashAttr} stroke-opacity="${strokeOpacity}" stroke-linecap="${obj.mode === 'highlighter' ? 'butt' : 'round'}" stroke-linejoin="round" />`;
      }

      let arrowSvg = '';
      if (obj.endArrow) {
        const arrowPts = computeFreehandArrowhead(obj.points, obj.strokeWidth);
        if (arrowPts) {
          const ap = `${arrowPts[0]},${arrowPts[1]} ${arrowPts[2]},${arrowPts[3]} ${arrowPts[4]},${arrowPts[5]}`;
          arrowSvg = `<polyline points="${ap}" fill="none" stroke="${isNeon ? '#ffffff' : escapeXml(obj.stroke)}" stroke-width="${Math.max(2, obj.strokeWidth * 0.88).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" />`;
        }
      }

      bodyParts.push(
        `<g transform="translate(${obj.x.toFixed(1)},${obj.y.toFixed(1)}) rotate(${obj.rotation.toFixed(1)})" opacity="${obj.opacity}">${strokeSvg}${arrowSvg}</g>`
      );
    } else if (obj.type === 'image') {
      const href = options.inlinedImages?.[obj.id] ?? obj.src;
      bodyParts.push(renderImageSvg(obj, href));
    } else if (isInteractiveFormatObject(obj)) {
      bodyParts.push(renderInteractiveFormatSvg(obj));
    }
  }

  let bgDefs = '';
  let bgRect = '';
  if (options.includeBackground !== false) {
    if (options.backgroundGradient) {
      const angle = options.backgroundGradient.angleDeg ?? 135;
      bgDefs += `<linearGradient id="obs-export-bg-grad" gradientTransform="rotate(${angle})"><stop offset="0%" stop-color="${escapeXml(options.backgroundGradient.start)}" /><stop offset="100%" stop-color="${escapeXml(options.backgroundGradient.end)}" /></linearGradient>`;
      bgRect = `<rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="url(#obs-export-bg-grad)" />`;
    } else {
      bgRect = `<rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="${escapeXml(bgColor)}" />`;
    }
  }

  const gridSvg = options.includeGrid
    ? buildExportGridSvg({
        gridStyle: options.gridStyle,
        gridSize: options.gridSize,
        gridColor: options.gridColor,
        viewX,
        viewY,
        width,
        height,
      })
    : { defs: '', rect: '' };

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewX} ${viewY} ${width} ${height}">
  <defs>
    <filter id="obs-shadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#0f172a" flood-opacity="0.12" />
    </filter>
    ${bgDefs}
    ${gridSvg.defs}
  </defs>
  ${bgRect}
  ${gridSvg.rect}
  ${bodyParts.join('\n')}
</svg>`;

  return { svg, width, height };
}

async function fetchImageUrlAsDataUrl(url: string): Promise<string | null> {
  if (!url || url.startsWith('data:')) return url || null;
  const candidates = [url];
  if (/^https?:\/\//i.test(url)) {
    candidates.push(`/api/v1/web/image-proxy?url=${encodeURIComponent(url)}`);
  }
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate);
      if (!res.ok) continue;
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to encode image'));
        reader.readAsDataURL(blob);
      });
      if (dataUrl.startsWith('data:')) return dataUrl;
    } catch {
      // Try next fallback candidate
    }
  }
  return null;
}

export async function inlineRemoteImages(
  objects: Record<string, BoardObject>
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const jobs: Promise<void>[] = [];
  for (const obj of Object.values(objects)) {
    if (obj.type !== 'image' || obj.src.startsWith('data:')) continue;
    jobs.push(
      fetchImageUrlAsDataUrl(obj.src).then((dataUrl) => {
        if (dataUrl) result[obj.id] = dataUrl;
      })
    );
  }
  await Promise.all(jobs);
  return result;
}

export async function rasterizeSvgToDataUrl(
  svg: string,
  width: number,
  height: number,
  pixelRatio = 2,
  options: {
    mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
    quality?: number;
    fallbackBgColor?: string;
  } = {}
): Promise<{ dataUrl: string; pixelWidth: number; pixelHeight: number }> {
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to render board SVG'));
      el.src = svgUrl;
    });

    const maxSide = 8192;
    const rawW = Math.max(1, Math.round(width * pixelRatio));
    const rawH = Math.max(1, Math.round(height * pixelRatio));
    const shrink = Math.min(1, maxSide / rawW, maxSide / rawH);
    const pixelWidth = Math.max(1, Math.round(rawW * shrink));
    const pixelHeight = Math.max(1, Math.round(rawH * shrink));

    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D rendering context');

    const mimeType = options.mimeType ?? 'image/png';
    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = options.fallbackBgColor || '#ffffff';
      ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    }

    ctx.scale(pixelWidth / width, pixelHeight / height);
    ctx.drawImage(img, 0, 0, width, height);
    const quality =
      mimeType === 'image/png'
        ? undefined
        : Math.max(0.5, Math.min(1, options.quality ?? 0.92));
    return {
      dataUrl: canvas.toDataURL(mimeType, quality),
      pixelWidth,
      pixelHeight,
    };
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function renderObjectsToRasterDataUrl(
  objects: Record<string, BoardObject>,
  options: ExportRasterOptions = {}
): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
}> {
  const inlinedImages = await inlineRemoteImages(objects);
  const { svg, width, height } = generateBoardSvg(objects, {
    ...options,
    inlinedImages,
  });
  const format = options.format ?? 'png';
  const mimeType =
    format === 'jpeg'
      ? 'image/jpeg'
      : format === 'webp'
        ? 'image/webp'
        : 'image/png';
  const { dataUrl, pixelWidth, pixelHeight } = await rasterizeSvgToDataUrl(
    svg,
    width,
    height,
    options.scale ?? 2,
    {
      mimeType,
      quality: options.quality,
      fallbackBgColor: options.backgroundColor ?? '#ffffff',
    }
  );
  return { dataUrl, width, height, pixelWidth, pixelHeight };
}

export async function downloadBoardSvg(
  board: Pick<BoardMetadata, 'title'>,
  objects: Record<string, BoardObject>,
  options: ExportSvgOptions & { fileNameSuffix?: string } = {}
): Promise<void> {
  const inlinedImages = await inlineRemoteImages(objects);
  const { svg } = generateBoardSvg(objects, { ...options, inlinedImages });
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const suffix = options.fileNameSuffix
    ? `-${sanitizeFileName(options.fileNameSuffix)}`
    : '';
  triggerBlobDownload(blob, `${sanitizeFileName(board.title)}${suffix}.svg`);
}

export async function downloadBoardRaster(
  board: Pick<BoardMetadata, 'title'>,
  objects: Record<string, BoardObject>,
  options: ExportRasterOptions = {}
): Promise<void> {
  const format = options.format ?? 'png';
  const { dataUrl } = await renderObjectsToRasterDataUrl(objects, options);
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const ext = format === 'jpeg' ? 'jpg' : format;
  const suffix = options.fileNameSuffix
    ? `-${sanitizeFileName(options.fileNameSuffix)}`
    : '';
  triggerBlobDownload(blob, `${sanitizeFileName(board.title)}${suffix}.${ext}`);
}

export async function downloadBoardPng(
  board: Pick<BoardMetadata, 'title'>,
  objects: Record<string, BoardObject>,
  options: ExportRasterOptions = {}
): Promise<void> {
  await downloadBoardRaster(board, objects, { ...options, format: 'png' });
}

export async function downloadBoardPdf(
  board: Pick<BoardMetadata, 'title'>,
  objects: Record<string, BoardObject>,
  options: ExportRasterOptions = {}
): Promise<void> {
  const { dataUrl, width, height } = await renderObjectsToRasterDataUrl(objects, {
    ...options,
    format: 'png',
    includeBackground: true,
    scale: options.scale ?? 2,
  });

  const orientation = width >= height ? 'landscape' : 'portrait';
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation,
    unit: 'pt',
    format: [width, height],
  });
  doc.setProperties({
    title: board.title,
    creator: 'OpenBoard Studio',
  });
  doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
  const suffix = options.fileNameSuffix
    ? `-${sanitizeFileName(options.fileNameSuffix)}`
    : '';
  doc.save(`${sanitizeFileName(board.title)}${suffix}.pdf`);
}

/**
 * Exports every Frame on the board as an individual slide page in a crisp
 * multi-page PDF presentation deck (sorted cleanly in reading order).
 */
export async function downloadFramesAsMultiPagePdf(
  board: Pick<BoardMetadata, 'title'>,
  allObjects: Record<string, BoardObject>,
  options: ExportRasterOptions & {
    frameIds?: string[];
    excludeBrowsers?: boolean;
  } = {}
): Promise<number> {
  const frames = Object.values(allObjects)
    .filter((o): o is FrameObject => {
      if (o.type !== 'frame') return false;
      if (!options.includeHidden && o.hidden) return false;
      if (options.frameIds && options.frameIds.length > 0) {
        return options.frameIds.includes(o.id);
      }
      return true;
    })
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 120) return a.y - b.y;
      return a.x - b.x;
    });

  if (frames.length === 0) {
    throw new Error('Tidak ada Frame untuk di-export ke PDF Multi-Halaman.');
  }

  const { jsPDF } = await import('jspdf');
  let doc: InstanceType<typeof jsPDF> | null = null;

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i]!;
    const resolved = resolveExportObjects(allObjects, {
      scope: 'frame',
      frameId: frame.id,
      excludeBrowsers: options.excludeBrowsers ?? true,
      includeHidden: options.includeHidden,
    });
    const { dataUrl, width, height } = await renderObjectsToRasterDataUrl(
      resolved.objects,
      {
        ...options,
        format: 'png',
        includeBackground: true,
        padding: options.padding ?? 0,
        fixedBounds: resolved.frameBounds,
        scale: options.scale ?? 2,
      }
    );
    const orientation = width >= height ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({ orientation, unit: 'pt', format: [width, height] });
      doc.setProperties({
        title: `${board.title} — Slides`,
        creator: 'OpenBoard Studio',
      });
    } else {
      doc.addPage([width, height], orientation);
    }
    doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
  }

  doc!.save(`${sanitizeFileName(board.title)}-slides.pdf`);
  return frames.length;
}

/**
 * Batch-exports each selected layer/frame as its own separate image or SVG file.
 */
export async function downloadLayersSeparately(
  board: Pick<BoardMetadata, 'title'>,
  allObjects: Record<string, BoardObject>,
  layerIds: string[],
  options: ExportRasterOptions & {
    outputFormat: 'png' | 'jpeg' | 'webp' | 'svg';
    excludeBrowsers?: boolean;
  }
): Promise<number> {
  let count = 0;
  for (let i = 0; i < layerIds.length; i += 1) {
    const id = layerIds[i]!;
    const target = allObjects[id];
    if (!target) continue;
    const resolved =
      target.type === 'frame'
        ? resolveExportObjects(allObjects, {
            scope: 'frame',
            frameId: target.id,
            excludeBrowsers: options.excludeBrowsers ?? true,
            includeHidden: true,
          })
        : resolveExportObjects(allObjects, {
            scope: 'layers',
            layerIds: [target.id],
            excludeBrowsers: false,
            includeHidden: true,
          });
    if (resolved.list.length === 0) continue;

    const rawName =
      target.layerName?.trim() ||
      (target.type === 'frame'
        ? target.title
        : target.type === 'image'
          ? target.alt
          : target.type === 'sticky' || target.type === 'text'
            ? target.text.split('\n')[0]?.slice(0, 24)
            : target.type) ||
      `layer-${i + 1}`;

    if (options.outputFormat === 'svg') {
      await downloadBoardSvg(board, resolved.objects, {
        ...options,
        fixedBounds: resolved.frameBounds,
        fileNameSuffix: `${i + 1}-${rawName}`,
      });
    } else {
      await downloadBoardRaster(board, resolved.objects, {
        ...options,
        format: options.outputFormat,
        fixedBounds: resolved.frameBounds,
        fileNameSuffix: `${i + 1}-${rawName}`,
      });
    }
    count += 1;
    // Brief stagger so Chromium allows sequential downloads cleanly
    if (i < layerIds.length - 1) {
      await new Promise((r) => window.setTimeout(r, 120));
    }
  }
  return count;
}

/**
 * Generates a structured Markdown document summarizing all notes, text boxes,
 * frames, docs, tables, and image references inside the selected export objects.
 */
export function generateBoardMarkdown(
  board: Pick<BoardMetadata, 'title' | 'description'>,
  objects: Record<string, BoardObject>
): string {
  const list = Object.values(objects)
    .filter((o) => !o.hidden)
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 80) return a.y - b.y;
      return a.x - b.x;
    });

  const lines: string[] = [`# ${board.title || 'OpenBoard Export'}`];
  if (board.description?.trim()) {
    lines.push('', `> ${board.description.trim()}`);
  }

  const frames = list.filter((o): o is FrameObject => o.type === 'frame');
  const assignedIds = new Set<string>();

  const formatItem = (obj: BoardObject): string | null => {
    if (obj.type === 'sticky') {
      const badge = obj.headerBadge?.trim() ? `**${obj.headerBadge.trim()}** — ` : '';
      const body = obj.text.trim();
      const tags =
        obj.tags && obj.tags.length > 0
          ? ` \`${obj.tags.map((t) => `#${t}`).join(' ')}\``
          : '';
      if (!body) return null;
      return `- ${badge}${body.replace(/\n+/g, '\n  ')}${tags}`;
    }
    if (obj.type === 'text') {
      const body = obj.text.trim();
      return body ? body : null;
    }
    if (obj.type === 'doc') {
      return `### ${obj.title}\n\n${obj.content.trim()}`;
    }
    if (obj.type === 'shape' && obj.text?.trim()) {
      return `- [${obj.shapeKind}] ${obj.text.trim()}`;
    }
    if (obj.type === 'image') {
      return `- 🖼️ **${obj.alt || 'Image'}**${/^https?:\/\//i.test(obj.src) ? ` — ${obj.src}` : ''}`;
    }
    if (obj.type === 'video') {
      const marks = (obj.bookmarks ?? [])
        .map((b) => {
          const m = Math.floor(b.timeSec / 60);
          const s = Math.floor(b.timeSec % 60).toString().padStart(2, '0');
          return `  - [${m}:${s}] ${b.label}`;
        })
        .join('\n');
      const header = `- 🎬 **${obj.title || 'Video Reference'}**${/^https?:\/\//i.test(obj.src) ? ` — ${obj.src}` : ''}`;
      return marks ? `${header}\n${marks}` : header;
    }
    if (obj.type === 'desktop_app') {
      return `- 🖥️ **${obj.title || 'Windows Desktop App'}**${obj.processName ? ` (${obj.processName})` : ''}`;
    }
    if (
      obj.type === 'table' ||
      obj.type === 'kanban' ||
      obj.type === 'timeline'
    ) {
      const rows = obj.records
        .map((r) => `- **[${r.status}]** ${r.title} (${r.assignee || 'Unassigned'})`)
        .join('\n');
      return `### ${obj.title}\n${rows}`;
    }
    return null;
  };

  for (const frame of frames) {
    assignedIds.add(frame.id);
    const childIds = findFrameContainedObjectIds(frame, objects);
    const sectionItems: string[] = [];
    for (const cid of childIds) {
      const child = objects[cid];
      if (!child || child.type === 'frame' || child.hidden) continue;
      assignedIds.add(cid);
      const formatted = formatItem(child);
      if (formatted) sectionItems.push(formatted);
    }
    lines.push('', `## ${frame.title || 'Frame'}`);
    if (sectionItems.length > 0) {
      lines.push('', ...sectionItems);
    }
  }

  const looseItems: string[] = [];
  for (const obj of list) {
    if (assignedIds.has(obj.id) || obj.type === 'frame') continue;
    const formatted = formatItem(obj);
    if (formatted) looseItems.push(formatted);
  }

  if (looseItems.length > 0) {
    if (frames.length > 0) {
      lines.push('', '## Catatan & Konten Kanvas');
    }
    lines.push('', ...looseItems);
  }

  return `${lines.join('\n')}\n`;
}

export function downloadBoardMarkdown(
  board: Pick<BoardMetadata, 'title' | 'description'>,
  objects: Record<string, BoardObject>,
  fileNameSuffix?: string
): void {
  const md = generateBoardMarkdown(board, objects);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const suffix = fileNameSuffix ? `-${sanitizeFileName(fileNameSuffix)}` : '';
  triggerBlobDownload(blob, `${sanitizeFileName(board.title)}${suffix}.md`);
}

/**
 * Renders the given objects to crisp PNG and copies the image directly to
 * the OS clipboard (native Electron clipboard in Desktop App, Web Clipboard API in browsers).
 */
export async function copyObjectsAsPngToClipboard(
  objects: Record<string, BoardObject>,
  options: ExportRasterOptions = {}
): Promise<{ pixelWidth: number; pixelHeight: number }> {
  const { dataUrl, pixelWidth, pixelHeight } = await renderObjectsToRasterDataUrl(
    objects,
    {
      ...options,
      format: 'png',
      scale: options.scale ?? 2,
    }
  );

  const bridge = getOpenBoardDesktopBridge();
  if (bridge?.copyImageToClipboard) {
    const ok = await bridge.copyImageToClipboard(dataUrl);
    if (ok) return { pixelWidth, pixelHeight };
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof window !== 'undefined' &&
    'ClipboardItem' in window
  ) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    await navigator.clipboard.write([
      new window.ClipboardItem({ 'image/png': blob }),
    ]);
    return { pixelWidth, pixelHeight };
  }

  throw new Error('Clipboard gambar tidak didukung di browser ini.');
}
