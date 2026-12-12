import crypto from 'node:crypto';
import {
  getObjectsBounds,
  type AiClusterGroupSummary,
  type BoardObject,
  type ConnectorObject,
  type FrameObject,
  type ShapeObject,
  type StickyNoteObject,
  type TextObject,
} from '@openboard/shared';

function makeAiId(prefix: string): string {
  return `ai-${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

const BRANCH_COLORS = [
  { fill: '#dbeafe', stroke: '#2563eb', leafFill: '#eff6ff' },
  { fill: '#dcfce7', stroke: '#16a34a', leafFill: '#f0fdf4' },
  { fill: '#fef3c7', stroke: '#d97706', leafFill: '#fffbeb' },
  { fill: '#fce7f3', stroke: '#db2777', leafFill: '#fdf2f8' },
  { fill: '#ede9fe', stroke: '#7c3aed', leafFill: '#f5f3ff' },
  { fill: '#cffafe', stroke: '#0891b2', leafFill: '#ecfeff' },
] as const;

const STICKY_THEMES = [
  { fill: '#fef08a', text: '#422006', frameFill: '#fffbeb', frameStroke: '#fcd34d' },
  { fill: '#bbf7d0', text: '#052e16', frameFill: '#f0fdf4', frameStroke: '#86efac' },
  { fill: '#bae6fd', text: '#082f49', frameFill: '#f0f9ff', frameStroke: '#7dd3fc' },
  { fill: '#ddd6fe', text: '#2e1065', frameFill: '#f5f3ff', frameStroke: '#c4b5fd' },
  { fill: '#fbcfe8', text: '#500724', frameFill: '#fdf2f8', frameStroke: '#f9a8d4' },
  { fill: '#fed7aa', text: '#431407', frameFill: '#fff7ed', frameStroke: '#fdba74' },
] as const;

export interface MindMapBlueprint {
  centralTopic: string;
  branches: Array<{ label: string; children: string[] }>;
}

export interface FlowchartBlueprint {
  title: string;
  steps: Array<{
    label: string;
    kind: 'start' | 'process' | 'decision' | 'end';
    yesBranch?: string;
    noBranch?: string;
  }>;
}

export interface SummaryBlueprint {
  title: string;
  overview: string;
  themes: string[];
  actionItems: string[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our',
  'are', 'was', 'were', 'will', 'have', 'has', 'had', 'not', 'but', 'all',
  'can', 'more', 'about', 'using', 'used', 'make', 'need', 'needs', 'when',
  'what', 'how', 'why', 'who', 'where', 'their', 'them', 'they', 'should',
  'would', 'could', 'also', 'very', 'just', 'like', 'each', 'some', 'than',
]);

function cleanLine(text: string): string {
  return text
    .replace(/^[\s\-*•\d.)]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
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

/**
 * Deterministic local mind-map parser: handles indented outlines, colon/comma lists,
 * or expands any free-text topic into structured radial facets.
 */
export function buildLocalMindMapBlueprint(prompt: string): MindMapBlueprint {
  const raw = prompt.trim() || 'Product Strategy';
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  // Case 1: Multi-line structured prompt (first line = center, rest = branches/leaves)
  if (lines.length >= 3) {
    const centralTopic = truncateText(cleanLine(lines[0]!), 64) || 'Central Topic';
    const branches: Array<{ label: string; children: string[] }> = [];
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i]!;
      const isIndented = /^\s{2,}/.test(line) || line.trimStart().startsWith('  -');
      const cleaned = truncateText(cleanLine(line), 64);
      if (!cleaned) continue;

      if (cleaned.includes(':')) {
        const [head, rest] = cleaned.split(':');
        const kids = (rest ?? '')
          .split(/[,;]+/)
          .map((s) => truncateText(cleanLine(s), 48))
          .filter(Boolean)
          .slice(0, 4);
        branches.push({
          label: truncateText(head?.trim() || cleaned, 42),
          children: kids.length > 0 ? kids : ['Key detail', 'Owner & timeline'],
        });
      } else if (isIndented && branches.length > 0) {
        const parent = branches[branches.length - 1]!;
        if (parent.children.length < 4) {
          parent.children.push(cleaned);
        }
      } else if (branches.length < 6) {
        branches.push({ label: cleaned, children: [] });
      }
    }

    if (branches.length >= 2) {
      return {
        centralTopic,
        branches: branches.map((b) => ({
          label: b.label,
          children:
            b.children.length > 0
              ? b.children
              : ['Core objective', 'Success metric'],
        })),
      };
    }
  }

  // Case 2: Comma/semicolon delimited topics ("Launch Plan: Marketing, Engineering, QA, Docs")
  if (raw.includes(':')) {
    const [head, rest] = raw.split(':');
    const items = (rest ?? '')
      .split(/[,;\n]+/)
      .map((s) => truncateText(cleanLine(s), 44))
      .filter(Boolean)
      .slice(0, 6);
    if (items.length >= 2) {
      return {
        centralTopic: truncateText(cleanLine(head ?? '') || 'Mind Map', 56),
        branches: items.map((item) => ({
          label: item,
          children: [`Define ${item.toLowerCase()} scope`, `Deliverables & owners`],
        })),
      };
    }
  }

  // Case 3: Natural-language single topic expansion
  const topic = truncateText(cleanLine(raw), 56);
  const shortTopic = topic.split(/\s+/).slice(0, 4).join(' ');
  return {
    centralTopic: topic,
    branches: [
      {
        label: 'Goals & Outcomes',
        children: [`Primary success metric for ${shortTopic}`, 'Target timeline & milestones'],
      },
      {
        label: 'Users & Needs',
        children: ['Core user personas', 'Top friction points to solve'],
      },
      {
        label: 'Core Capabilities',
        children: ['Must-have MVP scope', 'Nice-to-have enhancements'],
      },
      {
        label: 'Architecture & Ops',
        children: ['Data & reliability needs', 'Security & scalability'],
      },
      {
        label: 'Risks & Mitigations',
        children: ['Technical dependencies', 'Rollout & validation plan'],
      },
      {
        label: 'Next Actions',
        children: ['Assign owners', 'Run team review & vote'],
      },
    ],
  };
}

/**
 * Renders a structured MindMapBlueprint into collision-free Konva BoardObjects
 * (central rounded node, balanced left/right branches, leaf nodes, curved connectors).
 */
export function layoutMindMapObjects(
  blueprint: MindMapBlueprint,
  centerX: number,
  centerY: number,
  startZ = 10
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const centerW = 220;
  const centerH = 84;
  const rootId = makeAiId('mm-root');
  const rootNode: ShapeObject = {
    ...baseProps(z++),
    id: rootId,
    type: 'shape',
    shapeKind: 'rounded-rectangle',
    x: Math.round(centerX - centerW / 2),
    y: Math.round(centerY - centerH / 2),
    width: centerW,
    height: centerH,
    cornerRadius: 20,
    fill: '#4f46e5',
    stroke: '#3730a3',
    strokeWidth: 2.5,
    text: blueprint.centralTopic,
    textColor: '#ffffff',
    fontSize: 16,
    textAlign: 'center',
  };
  objects.push(rootNode);

  const branches = blueprint.branches.slice(0, 6);
  const half = Math.ceil(branches.length / 2);
  const rightBranches = branches.slice(0, half);
  const leftBranches = branches.slice(half);

  const placeSide = (
    sideBranches: Array<{ label: string; children: string[] }>,
    direction: 1 | -1,
    colorOffset: number
  ) => {
    const branchW = 186;
    const branchH = 62;
    const leafW = 176;
    const leafH = 48;
    const branchGapY = 172;
    const totalH = Math.max(0, (sideBranches.length - 1) * branchGapY);
    const startY = centerY - totalH / 2;

    sideBranches.forEach((branch, idx) => {
      const palette =
        BRANCH_COLORS[(idx + colorOffset) % BRANCH_COLORS.length]!;
      const bx =
        direction === 1
          ? Math.round(centerX + centerW / 2 + 120)
          : Math.round(centerX - centerW / 2 - 120 - branchW);
      const by = Math.round(startY + idx * branchGapY - branchH / 2);
      const branchId = makeAiId('mm-br');

      const branchNode: ShapeObject = {
        ...baseProps(z++),
        id: branchId,
        type: 'shape',
        shapeKind: 'rounded-rectangle',
        x: bx,
        y: by,
        width: branchW,
        height: branchH,
        cornerRadius: 14,
        fill: palette.fill,
        stroke: palette.stroke,
        strokeWidth: 2,
        text: branch.label,
        textColor: '#0f172a',
        fontSize: 14,
        textAlign: 'center',
      };
      objects.push(branchNode);

      const rootConn: ConnectorObject = {
        ...baseProps(z++),
        id: makeAiId('mm-c'),
        type: 'connector',
        connectorKind: 'curved',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: {
          objectId: rootId,
          anchor: direction === 1 ? 'right' : 'left',
          x: 0,
          y: 0,
        },
        end: {
          objectId: branchId,
          anchor: direction === 1 ? 'left' : 'right',
          x: 0,
          y: 0,
        },
        stroke: palette.stroke,
        strokeWidth: 2.25,
        startArrow: 'none',
        endArrow: 'filled-arrow',
      };
      objects.push(rootConn);

      const kids = branch.children.slice(0, 3);
      const leafGapY = 62;
      const kidsTotalH = Math.max(0, (kids.length - 1) * leafGapY);
      const kidsStartY = by + branchH / 2 - kidsTotalH / 2;

      kids.forEach((kidText, kIdx) => {
        const lx =
          direction === 1
            ? bx + branchW + 84
            : bx - 84 - leafW;
        const ly = Math.round(kidsStartY + kIdx * leafGapY - leafH / 2);
        const leafId = makeAiId('mm-lf');

        const leafNode: ShapeObject = {
          ...baseProps(z++),
          id: leafId,
          type: 'shape',
          shapeKind: 'rounded-rectangle',
          x: lx,
          y: ly,
          width: leafW,
          height: leafH,
          cornerRadius: 10,
          fill: palette.leafFill,
          stroke: palette.stroke,
          strokeWidth: 1.5,
          text: kidText,
          textColor: '#1e293b',
          fontSize: 12,
          textAlign: 'center',
        };
        objects.push(leafNode);

        const leafConn: ConnectorObject = {
          ...baseProps(z++),
          id: makeAiId('mm-lc'),
          type: 'connector',
          connectorKind: 'curved',
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          start: {
            objectId: branchId,
            anchor: direction === 1 ? 'right' : 'left',
            x: 0,
            y: 0,
          },
          end: {
            objectId: leafId,
            anchor: direction === 1 ? 'left' : 'right',
            x: 0,
            y: 0,
          },
          stroke: palette.stroke,
          strokeWidth: 1.75,
          startArrow: 'none',
          endArrow: 'dot',
        };
        objects.push(leafConn);
      });
    });
  };

  placeSide(rightBranches, 1, 0);
  placeSide(leftBranches, -1, rightBranches.length);
  return objects;
}

/**
 * Generates crisp brainstorming sticky notes from descriptions, bullets, or topic prompts.
 */
export function buildLocalStickyItems(prompt: string): string[] {
  const raw = prompt.trim();
  if (!raw) {
    return [
      'Clarify target user persona and primary pain point',
      'Sketch low-fidelity user journey across key touchpoints',
      'Identify top 3 technical constraints early',
      'Prototype fastest high-impact milestone first',
      'Define measurable success criteria for launch',
      'Run dot-voting workshop to lock sprint priorities',
    ];
  }

  const lines = raw
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length > 0);
  if (lines.length >= 2) {
    return lines.slice(0, 12).map((l) => truncateText(l, 150));
  }

  const parts = raw
    .split(/[.;]+/)
    .map(cleanLine)
    .filter((l) => l.length > 3);
  if (parts.length >= 2) {
    return parts.slice(0, 12).map((l) => truncateText(l, 150));
  }

  const topic = truncateText(cleanLine(raw), 72);
  return [
    `User insight: What problem does "${topic}" solve today?`,
    `Quick win: Smallest shippable slice for ${topic}`,
    `Experience: Ideal happy-path UX for ${topic}`,
    `Metric: How will we measure success for ${topic}?`,
    `Risk: Biggest bottleneck or assumption in ${topic}`,
    `Next step: Owner & first validation experiment`,
  ];
}

export function layoutStickyNotesObjects(
  items: string[],
  centerX: number,
  centerY: number,
  startZ = 10
): BoardObject[] {
  const noteW = 204;
  const noteH = 160;
  const gapX = 24;
  const gapY = 24;
  const cols = Math.min(3, Math.max(1, items.length));
  const rows = Math.ceil(items.length / cols);
  const gridW = cols * noteW + (cols - 1) * gapX;
  const gridH = rows * noteH + (rows - 1) * gapY;
  const startX = Math.round(centerX - gridW / 2);
  const startY = Math.round(centerY - gridH / 2);

  return items.map((text, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const theme = STICKY_THEMES[idx % STICKY_THEMES.length]!;
    const sticky: StickyNoteObject = {
      ...baseProps(startZ + idx),
      id: makeAiId('sticky'),
      type: 'sticky',
      x: startX + col * (noteW + gapX),
      y: startY + row * (noteH + gapY),
      width: noteW,
      height: noteH,
      fill: theme.fill,
      textColor: theme.text,
      fontSize: 15,
      textAlign: 'left',
      text,
    };
    return sticky;
  });
}

/**
 * Deterministic local flowchart parser supporting arrows (`A -> B -> Check? -> C`),
 * numbered/newline steps, and automatic decision-diamond detection.
 */
export function buildLocalFlowchartBlueprint(prompt: string): FlowchartBlueprint {
  const raw = prompt.trim();
  const segments = raw
    ? raw
        .split(/(?:\s*->\s*|\s*=>\s*|\r?\n)+/)
        .map(cleanLine)
        .filter((s) => s.length > 0)
    : [];

  if (segments.length >= 2) {
    const capped = segments.slice(0, 8);
    return {
      title: 'Workflow Flowchart',
      steps: capped.map((label, idx) => {
        const isDecision =
          label.endsWith('?') ||
          /^(if|check|verify|valid|approve|is|does|has)\b/i.test(label);
        const kind =
          idx === 0
            ? 'start'
            : idx === capped.length - 1
              ? 'end'
              : isDecision
                ? 'decision'
                : 'process';
        return {
          label: truncateText(label, 52),
          kind,
          noBranch: isDecision ? 'Handle fallback / retry' : undefined,
        };
      }),
    };
  }

  const topic = truncateText(cleanLine(raw || 'User Request'), 44);
  return {
    title: `${topic} — Flow`,
    steps: [
      { label: `Start: ${topic}`, kind: 'start' },
      { label: 'Validate input & permissions', kind: 'process' },
      {
        label: 'Validation passed?',
        kind: 'decision',
        noBranch: 'Return clear error feedback',
      },
      { label: 'Execute core action & persist', kind: 'process' },
      { label: 'Notify user & complete', kind: 'end' },
    ],
  };
}

export function layoutFlowchartObjects(
  blueprint: FlowchartBlueprint,
  centerX: number,
  centerY: number,
  startZ = 10
): BoardObject[] {
  const objects: BoardObject[] = [];
  let z = startZ;

  const stepGapY = 148;
  const totalH = Math.max(0, (blueprint.steps.length - 1) * stepGapY);
  const startY = Math.round(centerY - totalH / 2);

  // Title text above flow
  const titleObj: TextObject = {
    ...baseProps(z++),
    id: makeAiId('fc-title'),
    type: 'text',
    x: Math.round(centerX - 180),
    y: startY - 76,
    width: 360,
    height: 36,
    text: blueprint.title,
    fontFamily: 'Inter, sans-serif',
    fontSize: 20,
    fontWeight: 'bold',
    fontStyle: 'normal',
    textColor: '#1e293b',
    textAlign: 'center',
  };
  objects.push(titleObj);

  let prevId: string | null = null;
  let prevWasDecision = false;

  blueprint.steps.forEach((step, idx) => {
    const isDecision = step.kind === 'decision';
    const isTerminal = step.kind === 'start' || step.kind === 'end';
    const w = isDecision ? 200 : 220;
    const h = isDecision ? 104 : isTerminal ? 64 : 78;
    const x = Math.round(centerX - w / 2);
    const y = Math.round(startY + idx * stepGapY - h / 2);
    const id = makeAiId('fc-node');

    const fill =
      step.kind === 'start'
        ? '#dcfce7'
        : step.kind === 'end'
          ? '#fee2e2'
          : isDecision
            ? '#fef3c7'
            : '#e0e7ff';
    const stroke =
      step.kind === 'start'
        ? '#16a34a'
        : step.kind === 'end'
          ? '#e11d48'
          : isDecision
            ? '#d97706'
            : '#4f46e5';

    const node: ShapeObject = {
      ...baseProps(z++),
      id,
      type: 'shape',
      shapeKind: isDecision ? 'diamond' : 'rounded-rectangle',
      x,
      y,
      width: w,
      height: h,
      cornerRadius: isTerminal ? 32 : 12,
      fill,
      stroke,
      strokeWidth: 2,
      text: step.label,
      textColor: '#0f172a',
      fontSize: 13,
      textAlign: 'center',
    };
    objects.push(node);

    if (prevId) {
      const conn: ConnectorObject = {
        ...baseProps(z++),
        id: makeAiId('fc-c'),
        type: 'connector',
        connectorKind: 'straight',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: { objectId: prevId, anchor: 'bottom', x: 0, y: 0 },
        end: { objectId: id, anchor: 'top', x: 0, y: 0 },
        stroke: '#475569',
        strokeWidth: 2,
        startArrow: 'none',
        endArrow: 'filled-arrow',
        label: prevWasDecision ? 'Yes' : '',
      };
      objects.push(conn);
    }

    if (isDecision && step.noBranch) {
      const altId = makeAiId('fc-alt');
      const altNode: ShapeObject = {
        ...baseProps(z++),
        id: altId,
        type: 'shape',
        shapeKind: 'rounded-rectangle',
        x: x + w + 110,
        y: Math.round(y + h / 2 - 34),
        width: 196,
        height: 68,
        cornerRadius: 12,
        fill: '#fff1f2',
        stroke: '#f43f5e',
        strokeWidth: 1.75,
        text: step.noBranch,
        textColor: '#881337',
        fontSize: 12,
        textAlign: 'center',
      };
      objects.push(altNode);

      const altConn: ConnectorObject = {
        ...baseProps(z++),
        id: makeAiId('fc-ac'),
        type: 'connector',
        connectorKind: 'elbow',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        start: { objectId: id, anchor: 'right', x: 0, y: 0 },
        end: { objectId: altId, anchor: 'left', x: 0, y: 0 },
        stroke: '#e11d48',
        strokeWidth: 2,
        startArrow: 'none',
        endArrow: 'filled-arrow',
        label: 'No',
      };
      objects.push(altConn);
    }

    prevId = id;
    prevWasDecision = isDecision;
  });

  return objects;
}

/**
 * Extracts readable text snippets from board objects for summarization.
 */
export function extractBoardTextSnippets(
  allObjects: Record<string, BoardObject>,
  selectedIds?: string[]
): string[] {
  const pool =
    selectedIds && selectedIds.length > 0
      ? selectedIds
          .map((id) => allObjects[id])
          .filter((o): o is BoardObject => Boolean(o))
      : Object.values(allObjects);

  const snippets: string[] = [];
  for (const obj of pool) {
    let raw = '';
    if (obj.type === 'sticky' || obj.type === 'text') raw = obj.text;
    else if (obj.type === 'shape') raw = obj.text ?? '';
    else if (obj.type === 'frame') raw = `[Frame] ${obj.title}`;
    else if (obj.type === 'connector') raw = obj.label ?? '';
    else if (obj.type === 'doc') raw = `[Doc: ${obj.title}] ${obj.content}`;
    else if (obj.type === 'table' || obj.type === 'kanban' || obj.type === 'timeline') {
      raw = `[${obj.type}: ${obj.title}] ${obj.records.map((r) => `${r.title} (${r.status})`).join('; ')}`;
    } else if (obj.type === 'matrix') {
      raw = `[Matrix: ${obj.title}] ${Object.values(obj.cellNotes).flat().join('; ')}`;
    } else if (obj.type === 'prototype') {
      raw = `[Prototype: ${obj.title}] ${obj.screens.map((s) => s.name).join(' -> ')}`;
    } else if (obj.type === 'engage') {
      raw = `[Engage ${obj.activityKind}: ${obj.title}] ${obj.poll.question}`;
    } else if (obj.type === 'talktrack') {
      raw = `[Talktrack: ${obj.title}] ${obj.description} ${obj.chapters.map((c) => c.label).join('; ')}`;
    } else if (obj.type === 'flow_node') {
      raw = `[Flow Step: ${obj.title}] ${obj.prompt}`;
    }
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 2) {
      snippets.push(cleaned);
    }
  }
  return snippets;
}

export function buildLocalSummaryBlueprint(
  snippets: string[],
  customFocus?: string
): SummaryBlueprint {
  if (snippets.length === 0) {
    return {
      title: 'Board Summary',
      overview: 'This board currently has no text or sticky notes to summarize.',
      themes: ['Add sticky notes or shapes with text to generate a richer summary.'],
      actionItems: ['Capture team ideas on sticky notes', 'Cluster and dot-vote on top priorities'],
    };
  }

  // Keyword frequency for theme extraction
  const freq = new Map<string, number>();
  for (const s of snippets) {
    const unique = new Set(tokenize(s));
    for (const w of unique) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }

  const topKeywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word, cnt]) => `${word[0]!.toUpperCase()}${word.slice(1)} (${cnt})`);

  const actionPattern =
    /\b(add|build|create|fix|ship|launch|run|test|enable|review|improve|update|design|prioritize|assign|present)\b/i;
  const actionItems = snippets
    .filter((s) => !s.startsWith('[Frame]') && actionPattern.test(s))
    .slice(0, 4)
    .map((s) => truncateText(s, 110));

  const nonFrameCount = snippets.filter((s) => !s.startsWith('[Frame]')).length;
  const frameCount = snippets.length - nonFrameCount;

  return {
    title: customFocus?.trim()
      ? `Summary — ${truncateText(customFocus.trim(), 38)}`
      : 'Brainstorming Summary',
    overview: `Synthesized ${nonFrameCount} board note${nonFrameCount === 1 ? '' : 's'}${frameCount > 0 ? ` across ${frameCount} frame${frameCount === 1 ? '' : 's'}` : ''}.`,
    themes:
      topKeywords.length > 0
        ? topKeywords
        : ['General brainstorming notes captured'],
    actionItems:
      actionItems.length > 0
        ? actionItems
        : snippets.slice(0, 3).map((s) => truncateText(s, 110)),
  };
}

export function layoutSummaryObjects(
  blueprint: SummaryBlueprint,
  allObjects: Record<string, BoardObject>,
  fallbackCenterX: number,
  fallbackCenterY: number,
  startZ = 10
): { objects: BoardObject[]; summaryText: string } {
  const existingBounds = getObjectsBounds(Object.values(allObjects), allObjects);
  const frameW = 500;
  const frameH = 420;
  const fx = existingBounds
    ? Math.round(existingBounds.maxX + 96)
    : Math.round(fallbackCenterX - frameW / 2);
  const fy = existingBounds
    ? Math.round(existingBounds.minY)
    : Math.round(fallbackCenterY - frameH / 2);

  let z = startZ;
  const frame: FrameObject = {
    ...baseProps(z++),
    id: makeAiId('sum-frame'),
    type: 'frame',
    title: `✨ ${blueprint.title}`,
    x: fx,
    y: fy,
    width: frameW,
    height: frameH,
    fill: '#f5f3ff',
    stroke: '#a78bfa',
  };

  const overviewCard: StickyNoteObject = {
    ...baseProps(z++),
    id: makeAiId('sum-ov'),
    type: 'sticky',
    x: fx + 24,
    y: fy + 24,
    width: frameW - 48,
    height: 112,
    fill: '#ffffff',
    textColor: '#1e293b',
    fontSize: 14,
    textAlign: 'left',
    text: `${blueprint.overview}\n\nKey themes: ${blueprint.themes.join(' · ')}`,
  };

  const actionsText = blueprint.actionItems
    .map((item, idx) => `${idx + 1}. ${item}`)
    .join('\n');
  const actionsCard: StickyNoteObject = {
    ...baseProps(z++),
    id: makeAiId('sum-act'),
    type: 'sticky',
    x: fx + 24,
    y: fy + 154,
    width: frameW - 48,
    height: frameH - 178,
    fill: '#fef08a',
    textColor: '#422006',
    fontSize: 14,
    textAlign: 'left',
    text: `Key Takeaways & Action Items:\n\n${actionsText}`,
  };

  const summaryText = `${blueprint.overview} Themes: ${blueprint.themes.join(', ')}. Top actions: ${blueprint.actionItems.join(' | ')}`;
  return {
    objects: [frame, overviewCard, actionsCard],
    summaryText,
  };
}

/**
 * Organizes existing sticky notes into color-coded themed Frames non-destructively
 * using thematic keyword matching + token-overlap grouping.
 */
const THEMATIC_BUCKETS: Array<{ name: string; keywords: string[] }> = [
  {
    name: 'UX & Design',
    keywords: [
      'ui', 'ux', 'design', 'grid', 'zoom', 'layout', 'visual', 'color',
      'font', 'theme', 'dark', 'frame', 'slide', 'present', 'toolbar', 'cursor',
    ],
  },
  {
    name: 'Engineering & Sync',
    keywords: [
      'api', 'sync', 'yjs', 'crdt', 'server', 'backend', 'database', 'sql',
      'postgres', 'performance', 'cache', 'latency', 'auth', 'rbac', 'security',
      'export', 'import', 'snapshot', 'version', 'restore', 'autosave',
    ],
  },
  {
    name: 'Collaboration & Workshop',
    keywords: [
      'team', 'vote', 'voting', 'comment', 'reaction', 'timer', 'share',
      'guest', 'collaborate', 'retro', 'sprint', 'workshop', 'review', 'feedback',
    ],
  },
  {
    name: 'Actions & Roadmap',
    keywords: [
      'action', 'next', 'launch', 'ship', 'milestone', 'roadmap', 'priority',
      'prioritize', 'goal', 'metric', 'plan', 'phase', 'deliver', 'backlog',
    ],
  },
];

export function clusterExistingStickyNotes(
  allObjects: Record<string, BoardObject>,
  selectedIds?: string[],
  customClusters?: Array<{ title: string; stickyIds: string[] }>
): {
  patches: Record<string, Partial<BoardObject>>;
  newFrames: FrameObject[];
  clusters: AiClusterGroupSummary[];
  summaryText: string;
} {
  const candidateStickies = Object.values(allObjects).filter(
    (o): o is StickyNoteObject =>
      o.type === 'sticky' &&
      !o.locked &&
      (!selectedIds || selectedIds.length === 0 || selectedIds.includes(o.id))
  );

  if (candidateStickies.length === 0) {
    return {
      patches: {},
      newFrames: [],
      clusters: [],
      summaryText: 'No unlocked sticky notes found to organize.',
    };
  }

  let grouped: Array<{ title: string; stickies: StickyNoteObject[] }> = [];

  if (customClusters && customClusters.length > 0) {
    const byId = new Map(candidateStickies.map((s) => [s.id, s]));
    const assigned = new Set<string>();
    for (const grp of customClusters) {
      const matched = grp.stickyIds
        .map((id) => byId.get(id))
        .filter((s): s is StickyNoteObject => s !== undefined && !assigned.has(s.id));
      for (const m of matched) assigned.add(m.id);
      if (matched.length > 0) {
        grouped.push({ title: truncateText(grp.title, 40), stickies: matched });
      }
    }
    const leftovers = candidateStickies.filter((s) => !assigned.has(s.id));
    if (leftovers.length > 0) {
      grouped.push({ title: 'Additional Ideas', stickies: leftovers });
    }
  } else {
    const bucketMap = new Map<string, StickyNoteObject[]>();
    for (const sticky of candidateStickies) {
      const tokens = tokenize(sticky.text);
      let bestBucket = 'General Ideas';
      let bestScore = 0;

      for (const bucket of THEMATIC_BUCKETS) {
        let score = 0;
        for (const t of tokens) {
          if (bucket.keywords.some((kw) => t.includes(kw) || kw.includes(t))) {
            score += 1;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestBucket = bucket.name;
        }
      }

      const list = bucketMap.get(bestBucket) ?? [];
      list.push(sticky);
      bucketMap.set(bestBucket, list);
    }

    // If all stickies fell into 1 bucket and there are >= 4 notes, split cleanly into 2 balanced themes by top keyword
    if (bucketMap.size === 1 && candidateStickies.length >= 4) {
      const mid = Math.ceil(candidateStickies.length / 2);
      grouped = [
        { title: 'Cluster A — Primary Ideas', stickies: candidateStickies.slice(0, mid) },
        { title: 'Cluster B — Follow-Up Ideas', stickies: candidateStickies.slice(mid) },
      ];
    } else {
      grouped = Array.from(bucketMap.entries()).map(([title, stickies]) => ({
        title,
        stickies,
      }));
    }
  }

  // Anchor clusters nicely near the top-left of existing candidate stickies
  const bounds = getObjectsBounds(candidateStickies, allObjects);
  let cursorX = bounds ? Math.round(bounds.minX) : -400;
  const baseY = bounds ? Math.round(bounds.minY) : -220;

  const patches: Record<string, Partial<BoardObject>> = {};
  const newFrames: FrameObject[] = [];
  const clusters: AiClusterGroupSummary[] = [];

  const maxZ = Object.values(allObjects).reduce(
    (max, obj) => Math.max(max, obj.zIndex),
    0
  );
  let z = maxZ + 1;

  grouped.forEach((group, idx) => {
    const theme = STICKY_THEMES[idx % STICKY_THEMES.length]!;
    const cols = group.stickies.length >= 3 ? 2 : 1;
    const rows = Math.ceil(group.stickies.length / cols);
    const cellW = 204;
    const cellH = 160;
    const pad = 28;
    const gap = 20;
    const frameW = pad * 2 + cols * cellW + (cols - 1) * gap;
    const frameH = pad * 2 + rows * cellH + (rows - 1) * gap;

    const frame: FrameObject = {
      ...baseProps(z++),
      id: makeAiId('cl-frame'),
      type: 'frame',
      title: group.title,
      x: cursorX,
      y: baseY,
      width: frameW,
      height: frameH,
      fill: theme.frameFill,
      stroke: theme.frameStroke,
    };
    newFrames.push(frame);

    group.stickies.forEach((sticky, sIdx) => {
      const col = sIdx % cols;
      const row = Math.floor(sIdx / cols);
      patches[sticky.id] = {
        x: cursorX + pad + col * (cellW + gap),
        y: baseY + pad + row * (cellH + gap),
        width: cellW,
        height: cellH,
        fill: theme.fill,
        textColor: theme.text,
      };
    });

    clusters.push({
      frameTitle: group.title,
      stickyIds: group.stickies.map((s) => s.id),
      color: theme.fill,
    });

    cursorX += frameW + 48;
  });

  return {
    patches,
    newFrames,
    clusters,
    summaryText: `Organized ${candidateStickies.length} sticky note${candidateStickies.length === 1 ? '' : 's'} into ${grouped.length} themed cluster${grouped.length === 1 ? '' : 's'}.`,
  };
}
