import type {
  BoardObject,
  ConnectorObject,
  FrameObject,
  ShapeObject,
  StickyNoteObject,
  TemplateId,
  TextObject,
} from '@openboard/shared';

export const FRAME_PRESETS = [
  { id: '16:9', label: '16:9 Slide', width: 960, height: 540 },
  { id: '4:3', label: '4:3 Board', width: 800, height: 600 },
  { id: '1:1', label: '1:1 Square', width: 640, height: 640 },
  { id: 'mobile', label: 'Mobile', width: 390, height: 740 },
] as const;

export type FramePresetId = (typeof FRAME_PRESETS)[number]['id'];

export const FRAME_FILL_PALETTE = [
  { name: 'Paper', fill: '#ffffff', stroke: '#cbd5e1' },
  { name: 'Slate', fill: '#f8fafc', stroke: '#94a3b8' },
  { name: 'Indigo', fill: '#eef2ff', stroke: '#a5b4fc' },
  { name: 'Mint', fill: '#f0fdf4', stroke: '#86efac' },
  { name: 'Amber', fill: '#fffbeb', stroke: '#fcd34d' },
  { name: 'Rose', fill: '#fff1f2', stroke: '#fda4af' },
] as const;

export const STICKY_PALETTE = [
  { name: 'Butter', fill: '#fef08a', text: '#422006' },
  { name: 'Apricot', fill: '#fed7aa', text: '#431407' },
  { name: 'Mint', fill: '#bbf7d0', text: '#052e16' },
  { name: 'Sky', fill: '#bae6fd', text: '#082f49' },
  { name: 'Lavender', fill: '#ddd6fe', text: '#2e1065' },
  { name: 'Rose', fill: '#fbcfe8', text: '#500724' },
  { name: 'Coral', fill: '#fecdd3', text: '#4c0519' },
  { name: 'Cloud', fill: '#f8fafc', text: '#0f172a' },
  { name: 'Coral Pop', fill: '#fb7185', text: '#ffffff' },
  { name: 'Indigo Pro', fill: '#4f46e5', text: '#ffffff' },
  { name: 'Emerald', fill: '#10b981', text: '#ffffff' },
  { name: 'Charcoal', fill: '#1e293b', text: '#f8fafc' },
] as const;

export const STICKY_SHAPE_PRESETS = [
  { id: 'square' as const, label: 'Kotak', width: 200, height: 190 },
  { id: 'wide' as const, label: 'Lebar', width: 272, height: 164 },
  { id: 'tall' as const, label: 'Tinggi', width: 184, height: 260 },
  { id: 'rounded' as const, label: 'Soft', width: 210, height: 196 },
] as const;

export const STICKY_STYLE_OPTIONS = [
  { id: 'classic' as const, label: 'Classic' },
  { id: 'taped' as const, label: 'Taped' },
  { id: 'lined' as const, label: 'Lined' },
  { id: 'paper' as const, label: 'Paper' },
  { id: 'gradient' as const, label: 'Gradient' },
  { id: 'glass' as const, label: 'Glass' },
  { id: 'neon' as const, label: 'Neon' },
] as const;

export const STICKY_BADGE_PRESETS = [
  '',
  '💡 Ide',
  '🔥 Penting',
  '✅ Selesai',
  '⚡ Aksi',
  '⚠️ Risiko',
  '📌 Catatan',
] as const;

export const PEN_COLOR_PALETTE = [
  '#0f172a',
  '#4f46e5',
  '#0284c7',
  '#059669',
  '#facc15',
  '#f97316',
  '#e11d48',
  '#a855f7',
  '#06b6d4',
  '#ffffff',
] as const;

export const SHAPE_FILL_PALETTE = [
  '#ffffff',
  '#e0e7ff',
  '#bae6fd',
  '#d1fae5',
  '#fef3c7',
  '#fce7f3',
  '#ede9fe',
  '#f1f5f9',
  'transparent',
] as const;

export const STROKE_PALETTE = [
  '#0f172a',
  '#475569',
  '#4f46e5',
  '#0284c7',
  '#059669',
  '#d97706',
  '#db2777',
  '#e11d48',
] as const;

export const FONT_FAMILIES = [
  // Modern Sans-Serif
  { label: 'Inter Sans', value: 'Inter, sans-serif', category: 'Sans' },
  { label: 'Poppins', value: 'Poppins, sans-serif', category: 'Sans' },
  { label: 'Plus Jakarta Sans', value: '"Plus Jakarta Sans", sans-serif', category: 'Sans' },
  { label: 'Montserrat', value: 'Montserrat, sans-serif', category: 'Sans' },
  { label: 'Nunito Rounded', value: 'Nunito, sans-serif', category: 'Sans' },
  { label: 'Geometric (Trebuchet)', value: '"Trebuchet MS", sans-serif', category: 'Sans' },
  // Editorial & Classic Serif
  { label: 'Playfair Display', value: '"Playfair Display", Georgia, serif', category: 'Serif' },
  { label: 'Merriweather', value: 'Merriweather, Georgia, serif', category: 'Serif' },
  { label: 'Editorial Serif (Georgia)', value: 'Georgia, serif', category: 'Serif' },
  // Handwriting & Whiteboard Notes
  { label: 'Caveat Handwriting', value: 'Caveat, cursive', category: 'Handwriting' },
  { label: 'Patrick Hand', value: '"Patrick Hand", cursive', category: 'Handwriting' },
  { label: 'Kalam Sketch', value: 'Kalam, cursive', category: 'Handwriting' },
  { label: 'Pacifico Script', value: 'Pacifico, cursive', category: 'Handwriting' },
  // Display & Poster
  { label: 'Bebas Neue Poster', value: '"Bebas Neue", Impact, sans-serif', category: 'Display' },
  { label: 'Fredoka Playful', value: 'Fredoka, sans-serif', category: 'Display' },
  // Monospace & Code
  { label: 'JetBrains Mono', value: 'JetBrains Mono, monospace', category: 'Mono' },
  { label: 'Space Mono', value: '"Space Mono", monospace', category: 'Mono' },
] as const;

export function createObjectId(prefix = 'obj'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createStickyNote(
  partial: Partial<StickyNoteObject> & { x: number; y: number }
): StickyNoteObject {
  const ts = nowIso();
  const shapePreset = STICKY_SHAPE_PRESETS.find((p) => p.id === partial.stickyShape);
  return {
    id: partial.id ?? createObjectId('sticky'),
    type: 'sticky',
    layerName: partial.layerName,
    hidden: partial.hidden,
    x: partial.x,
    y: partial.y,
    width: partial.width ?? shapePreset?.width ?? 200,
    height: partial.height ?? shapePreset?.height ?? 180,
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    text: partial.text ?? 'Double-click to edit note',
    fill: partial.fill ?? STICKY_PALETTE[0].fill,
    textColor: partial.textColor ?? '#1e293b',
    fontSize: partial.fontSize ?? 15,
    textAlign: partial.textAlign ?? 'left',
    stickyStyle: partial.stickyStyle ?? 'classic',
    stickyShape: partial.stickyShape ?? 'square',
    fontFamily: partial.fontFamily,
    fontWeight: partial.fontWeight,
    fontStyle: partial.fontStyle,
    headerBadge: partial.headerBadge,
    tags: partial.tags ? [...partial.tags] : undefined,
    reactions: partial.reactions ? { ...partial.reactions } : undefined,
    authorName: partial.authorName,
    showAuthor: partial.showAuthor,
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createTextObject(
  partial: Partial<TextObject> & { x: number; y: number }
): TextObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('text'),
    type: 'text',
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 260,
    height: partial.height ?? 48,
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    text: partial.text ?? 'Double-click to edit text',
    fontFamily: partial.fontFamily ?? 'Inter, sans-serif',
    fontSize: partial.fontSize ?? 20,
    fontWeight: partial.fontWeight ?? 'normal',
    fontStyle: partial.fontStyle ?? 'normal',
    textDecoration: partial.textDecoration ?? 'none',
    backgroundColor: partial.backgroundColor ?? 'transparent',
    backgroundStyle: partial.backgroundStyle ?? 'solid',
    backgroundSecondaryColor: partial.backgroundSecondaryColor,
    backgroundOpacity: partial.backgroundOpacity ?? 1,
    backgroundImageSrc: partial.backgroundImageSrc,
    borderColor: partial.borderColor,
    borderWidth: partial.borderWidth,
    borderStyle: partial.borderStyle,
    cornerRadius: partial.cornerRadius,
    shadowPreset: partial.shadowPreset,
    shadowColor: partial.shadowColor,
    shadowBlur: partial.shadowBlur,
    shadowOpacity: partial.shadowOpacity,
    lineHeight: partial.lineHeight ?? 1.35,
    letterSpacing: partial.letterSpacing ?? 0,
    textTransform: partial.textTransform ?? 'none',
    textColor: partial.textColor ?? '#0f172a',
    textAlign: partial.textAlign ?? 'left',
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createShapeObject(
  partial: Partial<ShapeObject> & { x: number; y: number }
): ShapeObject {
  const ts = nowIso();
  const shapeKind = partial.shapeKind ?? 'rounded-rectangle';
  const isLineLike = shapeKind === 'line' || shapeKind === 'arrow';
  return {
    id: partial.id ?? createObjectId('shape'),
    type: 'shape',
    shapeKind,
    x: partial.x,
    y: partial.y,
    width: partial.width ?? (isLineLike ? 180 : 176),
    height: partial.height ?? (isLineLike ? 4 : 112),
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    fill: partial.fill ?? (isLineLike ? 'transparent' : '#e0e7ff'),
    stroke: partial.stroke ?? '#4f46e5',
    strokeWidth: partial.strokeWidth ?? 2,
    cornerRadius: partial.cornerRadius ?? (shapeKind === 'rounded-rectangle' ? 14 : 0),
    sides: partial.sides ?? 6,
    text: partial.text ?? '',
    textColor: partial.textColor ?? '#0f172a',
    fontSize: partial.fontSize ?? 14,
    textAlign: partial.textAlign ?? 'center',
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createConnectorObject(
  partial: Partial<ConnectorObject> & {
    start: ConnectorObject['start'];
    end: ConnectorObject['end'];
  }
): ConnectorObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('conn'),
    type: 'connector',
    connectorKind: partial.connectorKind ?? 'curved',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    rotation: 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 1,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: partial.frameId ?? null,
    start: partial.start,
    end: partial.end,
    stroke: partial.stroke ?? '#4f46e5',
    strokeWidth: partial.strokeWidth ?? 2.25,
    startArrow: partial.startArrow ?? 'none',
    endArrow: partial.endArrow ?? 'filled-arrow',
    lineStyle: partial.lineStyle ?? 'solid',
    customDash: partial.customDash ? [...partial.customDash] : undefined,
    animatedFlow: partial.animatedFlow ?? false,
    controlPoint: partial.controlPoint ?? null,
    curveStrength: partial.curveStrength ?? 1,
    headScale: partial.headScale ?? 1,
    customStartSvgPath: partial.customStartSvgPath,
    customEndSvgPath: partial.customEndSvgPath,
    labelStyle: partial.labelStyle ?? 'pill',
    doubleGap: partial.doubleGap,
    templateName: partial.templateName,
    label: partial.label ?? '',
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

export function createFrameObject(
  partial: Partial<FrameObject> & { x: number; y: number }
): FrameObject {
  const ts = nowIso();
  return {
    id: partial.id ?? createObjectId('frame'),
    type: 'frame',
    title: partial.title ?? 'Frame',
    x: partial.x,
    y: partial.y,
    width: partial.width ?? 800,
    height: partial.height ?? 500,
    rotation: partial.rotation ?? 0,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? 0,
    locked: partial.locked ?? false,
    groupId: partial.groupId ?? null,
    frameId: null,
    fill: partial.fill ?? '#ffffff',
    stroke: partial.stroke ?? '#cbd5e1',
    createdAt: partial.createdAt ?? ts,
    updatedAt: partial.updatedAt ?? ts,
  };
}

/**
 * Seed real, editable whiteboard objects matching each starter template.
 */
export function buildStarterTemplateObjects(
  templateId: TemplateId
): Record<string, BoardObject> {
  const list: BoardObject[] = [];

  if (templateId === 'architecture-diagram') {
    const title = createTextObject({
      id: 'tpl-arch-title',
      x: -420,
      y: -250,
      width: 520,
      height: 44,
      text: 'OpenBoard Studio — System Architecture',
      fontSize: 24,
      fontWeight: 'bold',
      textColor: '#312e81',
      zIndex: 1,
    });
    const client = createShapeObject({
      id: 'tpl-arch-client',
      shapeKind: 'rounded-rectangle',
      x: -420,
      y: -60,
      width: 190,
      height: 112,
      fill: '#bae6fd',
      stroke: '#0284c7',
      text: 'Browser Client\nReact + Konva',
      zIndex: 2,
    });
    const api = createShapeObject({
      id: 'tpl-arch-api',
      shapeKind: 'rounded-rectangle',
      x: -110,
      y: -156,
      width: 210,
      height: 108,
      fill: '#e0e7ff',
      stroke: '#4f46e5',
      text: 'Fastify REST API\nAuth · Boards · Export',
      zIndex: 3,
    });
    const ws = createShapeObject({
      id: 'tpl-arch-ws',
      shapeKind: 'rounded-rectangle',
      x: -110,
      y: 36,
      width: 210,
      height: 108,
      fill: '#ede9fe',
      stroke: '#7c3aed',
      text: 'Yjs WebSocket Sync\nCRDT + Live Cursors',
      zIndex: 4,
    });
    const db = createShapeObject({
      id: 'tpl-arch-db',
      shapeKind: 'rounded-rectangle',
      x: 216,
      y: -60,
      width: 196,
      height: 112,
      fill: '#d1fae5',
      stroke: '#059669',
      text: 'PostgreSQL + MinIO\nSnapshots & Assets',
      zIndex: 5,
    });
    const note = createStickyNote({
      id: 'tpl-arch-note',
      x: -420,
      y: 112,
      width: 204,
      height: 132,
      fill: '#fef08a',
      text: 'Tip: Drag any box to see connected arrows reroute automatically!',
      zIndex: 6,
    });

    const c1 = createConnectorObject({
      id: 'tpl-arch-c1',
      connectorKind: 'curved',
      start: { objectId: client.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: api.id, anchor: 'left', x: 0, y: 0 },
      stroke: '#4f46e5',
      label: 'HTTPS',
      zIndex: 7,
    });
    const c2 = createConnectorObject({
      id: 'tpl-arch-c2',
      connectorKind: 'curved',
      start: { objectId: client.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: ws.id, anchor: 'left', x: 0, y: 0 },
      stroke: '#7c3aed',
      label: 'WSS',
      zIndex: 8,
    });
    const c3 = createConnectorObject({
      id: 'tpl-arch-c3',
      connectorKind: 'elbow',
      start: { objectId: api.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: db.id, anchor: 'left', x: 0, y: 0 },
      stroke: '#059669',
      zIndex: 9,
    });
    const c4 = createConnectorObject({
      id: 'tpl-arch-c4',
      connectorKind: 'elbow',
      start: { objectId: ws.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: db.id, anchor: 'left', x: 0, y: 0 },
      stroke: '#059669',
      zIndex: 10,
    });

    list.push(title, client, api, ws, db, note, c1, c2, c3, c4);
  } else if (templateId === 'brainstorming') {
    list.push(
      createTextObject({
        id: 'tpl-bs-title',
        x: -360,
        y: -240,
        width: 480,
        text: 'Brainstorming Wall — Ideas & Themes',
        fontSize: 24,
        fontWeight: 'bold',
        textColor: '#0f172a',
        zIndex: 1,
      }),
      createStickyNote({
        id: 'tpl-bs-1',
        x: -360,
        y: -156,
        fill: '#fef08a',
        text: 'Smooth cursor-centered zoom and crisp adaptive grid',
        zIndex: 2,
      }),
      createStickyNote({
        id: 'tpl-bs-2',
        x: -120,
        y: -156,
        fill: '#fed7aa',
        text: 'Magnetic smart connectors that stay attached during drags',
        zIndex: 3,
      }),
      createStickyNote({
        id: 'tpl-bs-3',
        x: 120,
        y: -156,
        fill: '#bbf7d0',
        text: 'Fast keyboard shortcuts for power diagramming',
        zIndex: 4,
      }),
      createStickyNote({
        id: 'tpl-bs-4',
        x: -240,
        y: 60,
        fill: '#bae6fd',
        text: 'Inline text editing aligned at any zoom scale',
        zIndex: 5,
      }),
      createStickyNote({
        id: 'tpl-bs-5',
        x: 0,
        y: 60,
        fill: '#fbcfe8',
        text: 'Double-click any note to start typing your own ideas!',
        zIndex: 6,
      })
    );
  } else if (templateId === 'kanban-flow') {
    list.push(
      createShapeObject({
        id: 'tpl-kb-col1',
        shapeKind: 'rounded-rectangle',
        x: -384,
        y: -216,
        width: 240,
        height: 440,
        fill: '#f1f5f9',
        stroke: '#cbd5e1',
        strokeWidth: 1.5,
        zIndex: 1,
      }),
      createShapeObject({
        id: 'tpl-kb-col2',
        shapeKind: 'rounded-rectangle',
        x: -120,
        y: -216,
        width: 240,
        height: 440,
        fill: '#ecfdf5',
        stroke: '#a7f3d0',
        strokeWidth: 1.5,
        zIndex: 2,
      }),
      createShapeObject({
        id: 'tpl-kb-col3',
        shapeKind: 'rounded-rectangle',
        x: 144,
        y: -216,
        width: 240,
        height: 440,
        fill: '#eff6ff',
        stroke: '#bfdbfe',
        strokeWidth: 1.5,
        zIndex: 3,
      }),
      createTextObject({
        id: 'tpl-kb-h1',
        x: -364,
        y: -198,
        width: 200,
        text: 'Backlog',
        fontSize: 18,
        fontWeight: 'bold',
        zIndex: 4,
      }),
      createTextObject({
        id: 'tpl-kb-h2',
        x: -100,
        y: -198,
        width: 200,
        text: 'In Progress',
        fontSize: 18,
        fontWeight: 'bold',
        zIndex: 5,
      }),
      createTextObject({
        id: 'tpl-kb-h3',
        x: 164,
        y: -198,
        width: 200,
        text: 'Done',
        fontSize: 18,
        fontWeight: 'bold',
        zIndex: 6,
      }),
      createStickyNote({
        id: 'tpl-kb-card1',
        x: -364,
        y: -140,
        width: 200,
        height: 120,
        fill: '#fef08a',
        text: 'Phase 3: Fastify + PostgreSQL persistence',
        zIndex: 7,
      }),
      createStickyNote({
        id: 'tpl-kb-card2',
        x: -100,
        y: -140,
        width: 200,
        height: 120,
        fill: '#bae6fd',
        text: 'Phase 2: Interactive Whiteboard Engine',
        zIndex: 8,
      }),
      createStickyNote({
        id: 'tpl-kb-card3',
        x: 164,
        y: -140,
        width: 200,
        height: 120,
        fill: '#bbf7d0',
        text: 'Phase 1: Infinite Canvas Foundation',
        zIndex: 9,
      })
    );
  } else if (templateId === 'user-journey') {
    const s1 = createShapeObject({
      id: 'tpl-uj-1',
      shapeKind: 'rounded-rectangle',
      x: -420,
      y: -120,
      width: 170,
      height: 76,
      cornerRadius: 36,
      fill: '#fbcfe8',
      stroke: '#db2777',
      text: '1. Discover',
      zIndex: 1,
    });
    const s2 = createShapeObject({
      id: 'tpl-uj-2',
      shapeKind: 'rounded-rectangle',
      x: -200,
      y: -120,
      width: 170,
      height: 76,
      cornerRadius: 36,
      fill: '#ddd6fe',
      stroke: '#7c3aed',
      text: '2. Create Board',
      zIndex: 2,
    });
    const s3 = createShapeObject({
      id: 'tpl-uj-3',
      shapeKind: 'rounded-rectangle',
      x: 20,
      y: -120,
      width: 170,
      height: 76,
      cornerRadius: 36,
      fill: '#bae6fd',
      stroke: '#0284c7',
      text: '3. Diagram',
      zIndex: 3,
    });
    const s4 = createShapeObject({
      id: 'tpl-uj-4',
      shapeKind: 'rounded-rectangle',
      x: 240,
      y: -120,
      width: 170,
      height: 76,
      cornerRadius: 36,
      fill: '#bbf7d0',
      stroke: '#059669',
      text: '4. Collaborate',
      zIndex: 4,
    });
    list.push(
      s1,
      s2,
      s3,
      s4,
      createConnectorObject({
        id: 'tpl-uj-c1',
        connectorKind: 'straight',
        start: { objectId: s1.id, anchor: 'right', x: 0, y: 0 },
        end: { objectId: s2.id, anchor: 'left', x: 0, y: 0 },
        stroke: '#64748b',
        zIndex: 5,
      }),
      createConnectorObject({
        id: 'tpl-uj-c2',
        connectorKind: 'straight',
        start: { objectId: s2.id, anchor: 'right', x: 0, y: 0 },
        end: { objectId: s3.id, anchor: 'left', x: 0, y: 0 },
        stroke: '#64748b',
        zIndex: 6,
      }),
      createConnectorObject({
        id: 'tpl-uj-c3',
        connectorKind: 'straight',
        start: { objectId: s3.id, anchor: 'right', x: 0, y: 0 },
        end: { objectId: s4.id, anchor: 'left', x: 0, y: 0 },
        stroke: '#64748b',
        zIndex: 7,
      }),
      createStickyNote({
        id: 'tpl-uj-n1',
        x: -420,
        y: 12,
        width: 170,
        height: 128,
        fill: '#fef08a',
        text: 'Pick a starter blueprint from the dashboard',
        zIndex: 8,
      }),
      createStickyNote({
        id: 'tpl-uj-n2',
        x: 20,
        y: 12,
        width: 170,
        height: 128,
        fill: '#fed7aa',
        text: 'Drop stickies, shapes, arrows & sketches freely',
        zIndex: 9,
      })
    );
  } else if (templateId === 'retrospective-deck') {
    list.push(
      createFrameObject({
        id: 'tpl-retro-f1',
        title: '1. What Went Well',
        x: -760,
        y: -260,
        width: 480,
        height: 420,
        fill: '#f0fdf4',
        stroke: '#86efac',
        zIndex: 1,
      }),
      createFrameObject({
        id: 'tpl-retro-f2',
        title: '2. What To Improve',
        x: -220,
        y: -260,
        width: 480,
        height: 420,
        fill: '#fffbeb',
        stroke: '#fcd34d',
        zIndex: 2,
      }),
      createFrameObject({
        id: 'tpl-retro-f3',
        title: '3. Next Sprint Actions',
        x: 320,
        y: -260,
        width: 480,
        height: 420,
        fill: '#eef2ff',
        stroke: '#a5b4fc',
        zIndex: 3,
      }),
      createStickyNote({
        id: 'tpl-retro-s1',
        x: -724,
        y: -210,
        width: 196,
        height: 150,
        fill: '#bbf7d0',
        textColor: '#052e16',
        text: 'Real-time Yjs sync & live collaborator cursors shipped smoothly.',
        zIndex: 4,
      }),
      createStickyNote({
        id: 'tpl-retro-s2',
        x: -504,
        y: -210,
        width: 196,
        height: 150,
        fill: '#bbf7d0',
        textColor: '#052e16',
        text: 'Zero console errors across full multi-tab QA checks.',
        zIndex: 5,
      }),
      createStickyNote({
        id: 'tpl-retro-s3',
        x: -184,
        y: -210,
        width: 196,
        height: 150,
        fill: '#fef08a',
        textColor: '#422006',
        text: 'Add structured presentation frames & timeboxed voting workshops.',
        zIndex: 6,
      }),
      createStickyNote({
        id: 'tpl-retro-s4',
        x: 36,
        y: -210,
        width: 196,
        height: 150,
        fill: '#fed7aa',
        textColor: '#431407',
        text: 'Enable one-click version snapshots before large refactors.',
        zIndex: 7,
      }),
      createStickyNote({
        id: 'tpl-retro-s5',
        x: 356,
        y: -210,
        width: 196,
        height: 150,
        fill: '#bae6fd',
        textColor: '#082f49',
        text: 'Run a 3-minute dot-voting session to prioritize top Q4 items.',
        zIndex: 8,
      }),
      createStickyNote({
        id: 'tpl-retro-s6',
        x: 576,
        y: -210,
        width: 196,
        height: 150,
        fill: '#ddd6fe',
        textColor: '#2e1065',
        text: 'Click Present in the top bar to walk through all 3 frames!',
        zIndex: 9,
      })
    );
  }

  const record: Record<string, BoardObject> = {};
  for (const item of list) {
    record[item.id] = item;
  }
  return record;
}

/**
 * Instantiates a starter template with fresh unique IDs centered around a target world coordinate
 * so users can drop any template into an active board without overwriting existing objects.
 */
export function instantiateTemplateObjects(
  templateId: TemplateId,
  centerX: number,
  centerY: number,
  startingZIndex: number
): BoardObject[] {
  const raw = Object.values(buildStarterTemplateObjects(templateId));
  if (raw.length === 0) return [];
  const idMap = new Map<string, string>();
  for (const obj of raw) {
    idMap.set(obj.id, createObjectId(obj.type));
  }

  const nonConnectors = raw.filter((o) => o.type !== 'connector');
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of nonConnectors) {
    minX = Math.min(minX, obj.x);
    minY = Math.min(minY, obj.y);
    maxX = Math.max(maxX, obj.x + obj.width);
    maxY = Math.max(maxY, obj.y + obj.height);
  }
  const dx = Number.isFinite(minX) ? Math.round(centerX - (minX + maxX) / 2) : 0;
  const dy = Number.isFinite(minY) ? Math.round(centerY - (minY + maxY) / 2) : 0;

  return raw
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((obj, idx) => {
      const nextId = idMap.get(obj.id) ?? createObjectId(obj.type);
      if (obj.type === 'connector') {
        return {
          ...obj,
          id: nextId,
          zIndex: startingZIndex + idx,
          start: {
            ...obj.start,
            objectId: obj.start.objectId ? (idMap.get(obj.start.objectId) ?? null) : null,
            x: obj.start.x + dx,
            y: obj.start.y + dy,
          },
          end: {
            ...obj.end,
            objectId: obj.end.objectId ? (idMap.get(obj.end.objectId) ?? null) : null,
            x: obj.end.x + dx,
            y: obj.end.y + dy,
          },
        };
      }
      return {
        ...obj,
        id: nextId,
        x: obj.x + dx,
        y: obj.y + dy,
        zIndex: startingZIndex + idx,
      };
    });
}
