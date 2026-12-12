import crypto from 'node:crypto';
import type {
  BoardObject,
  ConnectorObject,
  DocObject,
  DocumentOutlineBlueprint,
  DocumentVisualizeRequest,
  DocumentVisualizeResponse,
  FrameObject,
  ShapeObject,
  StickyNoteObject,
  TextObject,
} from '@openboard/shared';
import type { ServerConfig } from '../config';
import { buildLocalDocumentOutline } from './documentParser';
import { queryExternalJsonWithFallback } from './providerAdapter';

function uid(prefix: string): string {
  return `docvis-${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function baseProps(zIndex: number) {
  const now = new Date().toISOString();
  return {
    rotation: 0,
    opacity: 1,
    zIndex,
    locked: false,
    groupId: null,
    frameId: null,
    createdAt: now,
    updatedAt: now,
  };
}

const CHAPTER_PALETTES = [
  { fill: '#dbeafe', stroke: '#2563eb', leafFill: '#eff6ff', frameFill: '#eff6ff', sticky: '#bae6fd', stickyText: '#082f49' },
  { fill: '#dcfce7', stroke: '#16a34a', leafFill: '#f0fdf4', frameFill: '#f0fdf4', sticky: '#bbf7d0', stickyText: '#052e16' },
  { fill: '#fef3c7', stroke: '#d97706', leafFill: '#fffbeb', frameFill: '#fffbeb', sticky: '#fef08a', stickyText: '#422006' },
  { fill: '#fce7f3', stroke: '#db2777', leafFill: '#fdf2f8', frameFill: '#fdf2f8', sticky: '#fbcfe8', stickyText: '#500724' },
  { fill: '#ede9fe', stroke: '#7c3aed', leafFill: '#f5f3ff', frameFill: '#f5f3ff', sticky: '#ddd6fe', stickyText: '#2e1065' },
  { fill: '#cffafe', stroke: '#0891b2', leafFill: '#ecfeff', frameFill: '#ecfeff', sticky: '#a5f3fc', stickyText: '#164e63' },
  { fill: '#ffedd5', stroke: '#ea580c', leafFill: '#fff7ed', frameFill: '#fff7ed', sticky: '#fed7aa', stickyText: '#431407' },
  { fill: '#e0e7ff', stroke: '#4f46e5', leafFill: '#eef2ff', frameFill: '#eef2ff', sticky: '#c7d2fe', stickyText: '#1e1b4b' },
] as const;

/**
 * 1. Collision-free Radial Mind Map (Root in center, Chapters left & right, Children fanned cleanly)
 */
export function layoutDocumentRadialMindMap(
  outline: DocumentOutlineBlueprint,
  centerX: number,
  centerY: number,
  startZ = 1
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const rootW = 248;
  const rootH = 84;
  const rootId = uid('root');
  const rootNode: ShapeObject = {
    ...baseProps(z++),
    id: rootId,
    type: 'shape',
    shapeKind: 'rounded-rectangle',
    x: Math.round(centerX - rootW / 2),
    y: Math.round(centerY - rootH / 2),
    width: rootW,
    height: rootH,
    cornerRadius: 22,
    fill: '#4f46e5',
    stroke: '#312e81',
    strokeWidth: 2.5,
    text: outline.title,
    textColor: '#ffffff',
    fontSize: 16,
    textAlign: 'center',
  };
  objects.push(rootNode);

  const branches = outline.branches.slice(0, 8);
  const rightCount = Math.ceil(branches.length / 2);
  const leftBranches = branches.slice(rightCount);
  const rightBranches = branches.slice(0, rightCount);

  const layoutSide = (
    sideBranches: typeof branches,
    side: 1 | -1,
    colorOffset: number
  ) => {
    const leafH = 48;
    const leafGap = 12;
    const branchGap = 34;

    const branchHeights = sideBranches.map((b) => {
      const count = Math.max(1, b.children.length);
      return Math.max(62, count * leafH + (count - 1) * leafGap);
    });
    const totalHeight =
      branchHeights.reduce((sum, h) => sum + h, 0) +
      Math.max(0, sideBranches.length - 1) * branchGap;

    let cursorY = centerY - totalHeight / 2;

    sideBranches.forEach((branch, idx) => {
      const palette =
        CHAPTER_PALETTES[(idx + colorOffset) % CHAPTER_PALETTES.length]!;
      const blockH = branchHeights[idx]!;
      const branchMidY = cursorY + blockH / 2;

      const bW = 210;
      const bH = 56;
      const bX =
        side === 1
          ? Math.round(centerX + rootW / 2 + 120)
          : Math.round(centerX - rootW / 2 - 120 - bW);
      const bY = Math.round(branchMidY - bH / 2);
      const bId = uid('br');

      objects.push({
        ...baseProps(z++),
        id: bId,
        type: 'shape',
        shapeKind: 'rounded-rectangle',
        x: bX,
        y: bY,
        width: bW,
        height: bH,
        cornerRadius: 14,
        fill: palette.fill,
        stroke: palette.stroke,
        strokeWidth: 2,
        text: branch.label,
        textColor: '#0f172a',
        fontSize: 13,
        textAlign: 'center',
      } satisfies ShapeObject);

      objects.push({
        ...baseProps(z++),
        id: uid('c'),
        type: 'connector',
        connectorKind: 'curved',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: { objectId: rootId, anchor: side === 1 ? 'right' : 'left', x: 0, y: 0 },
        end: { objectId: bId, anchor: side === 1 ? 'left' : 'right', x: 0, y: 0 },
        stroke: palette.stroke,
        strokeWidth: 2.25,
        startArrow: 'none',
        endArrow: 'filled-arrow',
      } satisfies ConnectorObject);

      const leafW = 240;
      const children = branch.children.slice(0, 5);
      const leafBlockH =
        children.length * leafH + Math.max(0, children.length - 1) * leafGap;
      let leafY = branchMidY - leafBlockH / 2;

      children.forEach((childText) => {
        const lId = uid('lf');
        const lX =
          side === 1 ? Math.round(bX + bW + 84) : Math.round(bX - 84 - leafW);

        objects.push({
          ...baseProps(z++),
          id: lId,
          type: 'shape',
          shapeKind: 'rounded-rectangle',
          x: lX,
          y: Math.round(leafY),
          width: leafW,
          height: leafH,
          cornerRadius: 10,
          fill: palette.leafFill,
          stroke: palette.stroke,
          strokeWidth: 1.25,
          text: childText,
          textColor: '#1e293b',
          fontSize: 11,
          textAlign: 'left',
        } satisfies ShapeObject);

        objects.push({
          ...baseProps(z++),
          id: uid('lc'),
          type: 'connector',
          connectorKind: 'curved',
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          start: { objectId: bId, anchor: side === 1 ? 'right' : 'left', x: 0, y: 0 },
          end: { objectId: lId, anchor: side === 1 ? 'left' : 'right', x: 0, y: 0 },
          stroke: palette.stroke,
          strokeWidth: 1.5,
          startArrow: 'none',
          endArrow: 'dot',
        } satisfies ConnectorObject);

        leafY += leafH + leafGap;
      });

      cursorY += blockH + branchGap;
    });
  };

  layoutSide(rightBranches, 1, 0);
  layoutSide(leftBranches, -1, rightBranches.length);
  return objects;
}

/**
 * 2. Horizontal Left-to-Right Tree Mind Map (Ideal for reading PDFs & articles top-to-bottom)
 */
export function layoutDocumentHorizontalTree(
  outline: DocumentOutlineBlueprint,
  centerX: number,
  centerY: number,
  startZ = 1
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const branches = outline.branches.slice(0, 8);
  const leafH = 46;
  const leafGap = 10;
  const branchGap = 28;
  const col1W = 240;
  const col2W = 220;
  const col3W = 290;

  const branchHeights = branches.map((b) => {
    const cnt = Math.max(1, b.children.length);
    return Math.max(58, cnt * leafH + (cnt - 1) * leafGap);
  });
  const totalH =
    branchHeights.reduce((s, h) => s + h, 0) +
    Math.max(0, branches.length - 1) * branchGap;

  const rootX = Math.round(centerX - (col1W + col2W + col3W + 200) / 2);
  const rootY = Math.round(centerY - 46);
  const rootId = uid('tree-root');

  objects.push({
    ...baseProps(z++),
    id: rootId,
    type: 'shape',
    shapeKind: 'rounded-rectangle',
    x: rootX,
    y: rootY,
    width: col1W,
    height: 92,
    cornerRadius: 18,
    fill: '#1e1b4b',
    stroke: '#4f46e5',
    strokeWidth: 2.5,
    text: outline.title,
    textColor: '#ffffff',
    fontSize: 15,
    textAlign: 'center',
  } satisfies ShapeObject);

  let cursorY = centerY - totalH / 2;
  const col2X = rootX + col1W + 100;
  const col3X = col2X + col2W + 90;

  branches.forEach((branch, idx) => {
    const palette = CHAPTER_PALETTES[idx % CHAPTER_PALETTES.length]!;
    const blockH = branchHeights[idx]!;
    const midY = cursorY + blockH / 2;
    const bId = uid('tree-br');

    objects.push({
      ...baseProps(z++),
      id: bId,
      type: 'shape',
      shapeKind: 'rounded-rectangle',
      x: col2X,
      y: Math.round(midY - 28),
      width: col2W,
      height: 56,
      cornerRadius: 12,
      fill: palette.fill,
      stroke: palette.stroke,
      strokeWidth: 2,
      text: branch.label,
      textColor: '#0f172a',
      fontSize: 13,
      textAlign: 'left',
    } satisfies ShapeObject);

    objects.push({
      ...baseProps(z++),
      id: uid('tree-c1'),
      type: 'connector',
      connectorKind: 'elbow',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      start: { objectId: rootId, anchor: 'right', x: 0, y: 0 },
      end: { objectId: bId, anchor: 'left', x: 0, y: 0 },
      stroke: palette.stroke,
      strokeWidth: 2,
      startArrow: 'none',
      endArrow: 'filled-arrow',
    } satisfies ConnectorObject);

    const children = branch.children.slice(0, 5);
    const leafBlockH =
      children.length * leafH + Math.max(0, children.length - 1) * leafGap;
    let leafY = midY - leafBlockH / 2;

    children.forEach((child) => {
      const lId = uid('tree-lf');
      objects.push({
        ...baseProps(z++),
        id: lId,
        type: 'shape',
        shapeKind: 'rounded-rectangle',
        x: col3X,
        y: Math.round(leafY),
        width: col3W,
        height: leafH,
        cornerRadius: 8,
        fill: palette.leafFill,
        stroke: palette.stroke,
        strokeWidth: 1.25,
        text: child,
        textColor: '#1e293b',
        fontSize: 11,
        textAlign: 'left',
      } satisfies ShapeObject);

      objects.push({
        ...baseProps(z++),
        id: uid('tree-c2'),
        type: 'connector',
        connectorKind: 'elbow',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: { objectId: bId, anchor: 'right', x: 0, y: 0 },
        end: { objectId: lId, anchor: 'left', x: 0, y: 0 },
        stroke: palette.stroke,
        strokeWidth: 1.4,
        startArrow: 'none',
        endArrow: 'arrow',
      } satisfies ConnectorObject);

      leafY += leafH + leafGap;
    });

    cursorY += blockH + branchGap;
  });

  return objects;
}

/**
 * 3. Visual Executive Summary Board (Summary Frame + Key Takeaways Stickies + Action Checklist Doc)
 */
export function layoutDocumentVisualSummary(
  outline: DocumentOutlineBlueprint,
  centerX: number,
  centerY: number,
  startZ = 1
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const frameW = 720;
  const frameH = 500;
  const frameX = Math.round(centerX - 580);
  const frameY = Math.round(centerY - frameH / 2);
  const frameId = uid('vsum-frm');

  objects.push({
    ...baseProps(z++),
    id: frameId,
    type: 'frame',
    title: `Visual Summary · ${outline.title}`,
    x: frameX,
    y: frameY,
    width: frameW,
    height: frameH,
    fill: '#ffffff',
    stroke: '#818cf8',
  } satisfies FrameObject);

  // Overview Banner Card
  objects.push({
    ...baseProps(z++),
    id: uid('vsum-hdr'),
    type: 'shape',
    shapeKind: 'rounded-rectangle',
    x: frameX + 24,
    y: frameY + 24,
    width: frameW - 48,
    height: 116,
    cornerRadius: 14,
    fill: '#eef2ff',
    stroke: '#6366f1',
    strokeWidth: 1.5,
    text: `${outline.title}\n\n${outline.overview}`,
    textColor: '#1e1b4b',
    fontSize: 13,
    textAlign: 'left',
  } satisfies ShapeObject);

  // Key Takeaways Header
  objects.push({
    ...baseProps(z++),
    id: uid('vsum-lbl'),
    type: 'text',
    x: frameX + 24,
    y: frameY + 156,
    width: 300,
    height: 28,
    text: 'Key Takeaways',
    fontFamily: 'Inter, sans-serif',
    fontSize: 15,
    fontWeight: 'bold',
    fontStyle: 'normal',
    textColor: '#312e81',
    textAlign: 'left',
  } satisfies TextObject);

  // Key Takeaways Color-Coded Stickies (2×2 or 3×2 grid)
  const takeaways = outline.keyTakeaways.slice(0, 6);
  const cols = takeaways.length <= 4 ? 2 : 3;
  const cardW = cols === 2 ? 324 : 212;
  const cardH = 132;
  takeaways.forEach((tk, idx) => {
    const palette = CHAPTER_PALETTES[idx % CHAPTER_PALETTES.length]!;
    objects.push({
      ...baseProps(z++),
      id: uid('vsum-tk'),
      type: 'sticky',
      x: frameX + 24 + (idx % cols) * (cardW + 20),
      y: frameY + 190 + Math.floor(idx / cols) * (cardH + 18),
      width: cardW,
      height: cardH,
      fill: palette.sticky,
      textColor: palette.stickyText,
      fontSize: 13,
      textAlign: 'left',
      text: `${idx + 1}. ${tk}`,
    } satisfies StickyNoteObject);
  });

  // Companion Interactive Doc with Full Outline & Action Checklist right beside Summary Frame
  const docContent = [
    `# ${outline.title}`,
    outline.overview,
    '',
    '## Action Checklist',
    ...outline.actionItems.map((a) => `- [ ] ${a}`),
    '',
    '## Document Outline',
    ...outline.branches.flatMap((b) => [
      `### ${b.label}`,
      ...b.children.map((c) => `- ${c}`),
    ]),
  ].join('\n');

  const docObj: DocObject = {
    ...baseProps(z++),
    id: uid('vsum-doc'),
    type: 'doc',
    title: `${outline.title} · Notes`,
    content: docContent,
    accentColor: '#4f46e5',
    x: frameX + frameW + 52,
    y: frameY,
    width: 440,
    height: frameH,
  };
  objects.push(docObj);

  return objects;
}

/**
 * 4. Study / Concept Cards Board (One themed Frame per chapter with editable Sticky Notes)
 */
export function layoutDocumentStudyCards(
  outline: DocumentOutlineBlueprint,
  centerX: number,
  centerY: number,
  startZ = 1
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const branches = outline.branches.slice(0, 6);
  const cols = Math.min(3, Math.max(1, branches.length));
  const frameW = 300;
  const frameH = 380;
  const gapX = 56;
  const gapY = 64;
  const rows = Math.ceil(branches.length / cols);

  const totalW = cols * frameW + (cols - 1) * gapX;
  const totalH = rows * frameH + (rows - 1) * gapY;
  const startX = Math.round(centerX - totalW / 2);
  const startY = Math.round(centerY - totalH / 2);

  let prevFrameId: string | null = null;

  branches.forEach((branch, idx) => {
    const palette = CHAPTER_PALETTES[idx % CHAPTER_PALETTES.length]!;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const fx = startX + col * (frameW + gapX);
    const fy = startY + row * (frameH + gapY);
    const fId = uid('study-frm');

    objects.push({
      ...baseProps(z++),
      id: fId,
      type: 'frame',
      title: `${idx + 1}. ${branch.label}`,
      x: fx,
      y: fy,
      width: frameW,
      height: frameH,
      fill: palette.frameFill,
      stroke: palette.stroke,
    } satisfies FrameObject);

    branch.children.slice(0, 4).forEach((child, cIdx) => {
      objects.push({
        ...baseProps(z++),
        id: uid('study-st'),
        type: 'sticky',
        x: fx + 20,
        y: fy + 20 + cIdx * 86,
        width: frameW - 40,
        height: 74,
        fill: palette.sticky,
        textColor: palette.stickyText,
        fontSize: 12,
        textAlign: 'left',
        text: child,
      } satisfies StickyNoteObject);
    });

    if (prevFrameId && col > 0) {
      objects.push({
        ...baseProps(z++),
        id: uid('study-conn'),
        type: 'connector',
        connectorKind: 'straight',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: { objectId: prevFrameId, anchor: 'right', x: 0, y: 0 },
        end: { objectId: fId, anchor: 'left', x: 0, y: 0 },
        stroke: palette.stroke,
        strokeWidth: 2,
        startArrow: 'none',
        endArrow: 'filled-arrow',
      } satisfies ConnectorObject);
    }
    prevFrameId = fId;
  });

  return objects;
}

function isValidOutlineBlueprint(candidate: unknown): candidate is DocumentOutlineBlueprint {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Partial<DocumentOutlineBlueprint>;
  return (
    typeof obj.title === 'string' &&
    Array.isArray(obj.branches) &&
    obj.branches.length > 0 &&
    obj.branches.every(
      (b) =>
        b &&
        typeof b.label === 'string' &&
        Array.isArray(b.children)
    )
  );
}

export async function executeDocumentVisualization(
  req: DocumentVisualizeRequest,
  boardObjects: Record<string, BoardObject>,
  aiConfig: ServerConfig['ai']
): Promise<DocumentVisualizeResponse> {
  const centerX = typeof req.centerX === 'number' ? req.centerX : 0;
  const centerY = typeof req.centerY === 'number' ? req.centerY : 0;
  const depth = req.depth ?? 'standard';
  const maxZ = Object.values(boardObjects).reduce(
    (max, o) => Math.max(max, o.zIndex),
    0
  );
  const startZ = maxZ + 1;

  let outline: DocumentOutlineBlueprint | null = null;
  let engineUsed = aiConfig.provider;
  let fallbackNotice: string | undefined;

  if (req.prebuiltOutline && isValidOutlineBlueprint(req.prebuiltOutline)) {
    outline = req.prebuiltOutline;
    engineUsed = 'local';
  } else {
    const branchTarget =
      depth === 'brief' ? '3-4' : depth === 'detailed' ? '6-8' : '4-6';
    const childTarget =
      depth === 'brief' ? '2' : depth === 'detailed' ? '4-5' : '3-4';

    const ext = await queryExternalJsonWithFallback({
      providerOverride: req.providerOverride,
      aiConfig,
      systemPrompt:
        'You are a visual knowledge architect. Return ONLY strict JSON matching: {"title":"string","overview":"2-sentence summary","keyTakeaways":["string"],"actionItems":["string"],"branches":[{"label":"Chapter or Theme","children":["concise key point"]}]}. Use the same language as the input document.',
      userPrompt: `Analyze this document and create a ${branchTarget} branch mind map outline with ${childTarget} crisp child points per branch:\n\nTitle hint: ${req.title || 'Untitled Document'}\n\n${req.text.slice(0, 14_000)}`,
    });

    engineUsed = ext.engineUsed;
    fallbackNotice = ext.fallbackNotice;

    if (ext.data && isValidOutlineBlueprint(ext.data)) {
      const normalized = ext.data;
      outline = {
        title: normalized.title.trim() || req.title || 'Document Mind Map',
        overview:
          typeof normalized.overview === 'string' && normalized.overview.trim()
            ? normalized.overview.trim()
            : `Visual overview of ${normalized.title}`,
        keyTakeaways: Array.isArray(normalized.keyTakeaways)
          ? normalized.keyTakeaways.filter((t): t is string => typeof t === 'string').slice(0, 6)
          : normalized.branches.slice(0, 4).map((b) => `${b.label}: ${b.children[0] ?? ''}`),
        actionItems: Array.isArray(normalized.actionItems)
          ? normalized.actionItems.filter((a): a is string => typeof a === 'string').slice(0, 5)
          : normalized.branches.slice(0, 3).map((b) => `Review ${b.label}`),
        branches: normalized.branches.slice(0, 8).map((b) => ({
          label: b.label.slice(0, 48),
          children: b.children
            .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            .slice(0, 5)
            .map((c) => c.slice(0, 84)),
        })),
      };
    }

    if (!outline) {
      engineUsed = 'local';
      outline = buildLocalDocumentOutline(
        req.text,
        depth,
        req.title || 'Document Mind Map'
      );
    }
  }

  let objects: BoardObject[];
  switch (req.style) {
    case 'tree-mindmap':
      objects = layoutDocumentHorizontalTree(outline, centerX, centerY, startZ);
      break;
    case 'visual-summary':
      objects = layoutDocumentVisualSummary(outline, centerX, centerY, startZ);
      break;
    case 'study-cards':
      objects = layoutDocumentStudyCards(outline, centerX, centerY, startZ);
      break;
    case 'radial-mindmap':
    default:
      objects = layoutDocumentRadialMindMap(outline, centerX, centerY, startZ);
      break;
  }

  const styleLabels: Record<DocumentVisualizeRequest['style'], string> = {
    'radial-mindmap': 'Radial Mind Map',
    'tree-mindmap': 'Horizontal Tree Mind Map',
    'visual-summary': 'Visual Executive Summary',
    'study-cards': 'Study Concept Cards',
  };

  return {
    style: req.style,
    engineUsed,
    fallbackNotice,
    summaryText: `Generated ${styleLabels[req.style]} for "${outline.title}" (${outline.branches.length} branches, ${objects.length} canvas objects).`,
    outline,
    objects,
  };
}
