import type {
  BoardObject,
  DocumentOutlineBlueprint,
  DocumentSummaryDepth,
  DocumentVisualizeResponse,
  DocumentVisualStyle,
} from '@openboard/shared';
import { createDocObject } from './formatFactories';
import {
  createConnectorObject,
  createFrameObject,
  createShapeObject,
  createStickyNote,
  createTextObject,
  STICKY_PALETTE,
} from './templateObjects';

/**
 * Generates a copy-ready prompt that users can paste into ANY free Web AI chat
 * (ChatGPT free, Claude free, Google Gemini web, DeepSeek web) and paste the reply back!
 */
export function buildFreeWebAiPrompt(
  title: string,
  text: string,
  depth: DocumentSummaryDepth
): string {
  const branchSpec =
    depth === 'brief'
      ? '3-4 main branches with 2 concise bullet points each'
      : depth === 'detailed'
        ? '6-8 main branches with 4 concise bullet points each'
        : '4-6 main branches with 3 concise bullet points each';

  return [
    'Analyze the document below and return ONLY valid JSON matching this exact schema (use the same language as the document):',
    '```json',
    '{',
    '  "title": "Short Document Title",',
    '  "overview": "2-sentence executive summary of the document",',
    '  "keyTakeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"],',
    '  "actionItems": ["Action item 1", "Action item 2"],',
    '  "branches": [',
    '    { "label": "Chapter / Theme 1", "children": ["Point A", "Point B", "Point C"] }',
    '  ]',
    '}',
    '```',
    `Requirements: Produce ${branchSpec}. Keep each node label concise (max 10 words).`,
    '',
    `DOCUMENT TITLE: ${title || 'Untitled Document'}`,
    'DOCUMENT CONTENT:',
    text.slice(0, 12_000),
  ].join('\n');
}

/**
 * Parses either strict JSON OR a Markdown outline pasted back from ChatGPT / Claude / Gemini / DeepSeek Web!
 */
export function parseFreeWebAiReply(
  reply: string,
  fallbackTitle: string
): DocumentOutlineBlueprint | null {
  const trimmed = reply.trim();
  if (!trimmed) return null;

  // 1. Try JSON extraction first (supports fenced ```json ... ``` or bare JSON)
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(
        candidate.slice(firstBrace, lastBrace + 1)
      ) as Partial<DocumentOutlineBlueprint>;
      if (Array.isArray(parsed.branches) && parsed.branches.length > 0) {
        const cleanBranches = parsed.branches
          .filter((b) => b && typeof b.label === 'string' && b.label.trim())
          .slice(0, 8)
          .map((b) => ({
            label: b.label.trim().slice(0, 56),
            children: Array.isArray(b.children)
              ? b.children
                  .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                  .slice(0, 6)
                  .map((c) => c.trim().slice(0, 84))
              : [],
          }));
        if (cleanBranches.length > 0) {
          return {
            title:
              typeof parsed.title === 'string' && parsed.title.trim()
                ? parsed.title.trim().slice(0, 64)
                : fallbackTitle,
            overview:
              typeof parsed.overview === 'string' && parsed.overview.trim()
                ? parsed.overview.trim()
                : `Visual synthesis of ${fallbackTitle}`,
            keyTakeaways: Array.isArray(parsed.keyTakeaways)
              ? parsed.keyTakeaways
                  .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
                  .slice(0, 6)
              : cleanBranches.slice(0, 4).map((b) => `${b.label}: ${b.children[0] ?? ''}`),
            actionItems: Array.isArray(parsed.actionItems)
              ? parsed.actionItems
                  .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
                  .slice(0, 6)
              : cleanBranches.slice(0, 3).map((b) => `Review ${b.label}`),
            branches: cleanBranches,
          };
        }
      }
    } catch {
      // Fall through to Markdown outline parsing
    }
  }

  // 2. Parse Markdown headings + bullets if the web chat replied with Markdown
  return buildClientLocalOutline(trimmed, 'standard', fallbackTitle);
}

export function buildClientLocalOutline(
  rawText: string,
  depth: DocumentSummaryDepth = 'standard',
  fallbackTitle = 'Document Mind Map'
): DocumentOutlineBlueprint {
  const maxBranches = depth === 'brief' ? 4 : depth === 'detailed' ? 8 : 6;
  const maxChildren = depth === 'brief' ? 2 : depth === 'detailed' ? 5 : 3;
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let title = fallbackTitle;
  const branches: Array<{ label: string; children: string[] }> = [];
  let current: { label: string; children: string[] } | null = null;

  for (const line of lines) {
    if (/^#\s+/.test(line) && branches.length === 0 && !current) {
      title = line.replace(/^#\s+/, '').trim().slice(0, 56);
      continue;
    }
    if (/^#{1,4}\s+/.test(line) || /^(?:\d+[.)]|BAB\s+[IVX\d]+|Chapter\s+\d+)/i.test(line)) {
      const label = line.replace(/^#+\s*/, '').trim().slice(0, 46);
      current = { label, children: [] };
      branches.push(current);
      continue;
    }
    const clean = line.replace(/^[-*•\d.)\s\[\]xX]+/, '').trim();
    if (!clean) continue;
    if (!current) {
      current = { label: 'Main Ideas', children: [] };
      branches.push(current);
    }
    if (current.children.length < maxChildren) {
      current.children.push(clean.slice(0, 74));
    }
  }

  const finalBranches =
    branches.length > 0
      ? branches.slice(0, maxBranches).map((b) => ({
          label: b.label,
          children: b.children.length > 0 ? b.children : ['Key concept details'],
        }))
      : [
          {
            label: 'Core Overview',
            children: lines.slice(0, maxChildren).map((l) => l.slice(0, 74)),
          },
        ];

  return {
    title,
    overview:
      lines.find((l) => !l.startsWith('#') && !l.startsWith('-'))?.slice(0, 180) ??
      `Structured visual overview of ${title}.`,
    keyTakeaways: finalBranches
      .slice(0, 4)
      .map((b) => `${b.label}: ${b.children[0] ?? 'Key insight'}`),
    actionItems: finalBranches.slice(0, 4).map((b) => `Follow up on ${b.label}`),
    branches: finalBranches,
  };
}

/**
 * Offline client-side visual layout builder when backend API is unavailable.
 */
export function buildClientOfflineDocumentVisualization(options: {
  title: string;
  text: string;
  style: DocumentVisualStyle;
  depth: DocumentSummaryDepth;
  centerX: number;
  centerY: number;
  prebuiltOutline?: DocumentOutlineBlueprint;
}): DocumentVisualizeResponse {
  const outline =
    options.prebuiltOutline ??
    buildClientLocalOutline(options.text, options.depth, options.title);
  const { centerX, centerY, style } = options;
  const objects: BoardObject[] = [];

  if (style === 'visual-summary') {
    const frame = createFrameObject({
      title: `Visual Summary · ${outline.title}`,
      x: Math.round(centerX - 420),
      y: Math.round(centerY - 240),
      width: 680,
      height: 460,
      fill: '#ffffff',
      stroke: '#818cf8',
    });
    const overviewCard = createShapeObject({
      shapeKind: 'rounded-rectangle',
      x: frame.x + 24,
      y: frame.y + 24,
      width: 632,
      height: 110,
      fill: '#eef2ff',
      stroke: '#6366f1',
      text: `${outline.title}\n\n${outline.overview}`,
      textAlign: 'left',
      fontSize: 13,
    });
    objects.push(frame, overviewCard);
    outline.keyTakeaways.slice(0, 4).forEach((tk, idx) => {
      const swatch = STICKY_PALETTE[idx % STICKY_PALETTE.length]!;
      objects.push(
        createStickyNote({
          x: frame.x + 24 + (idx % 2) * 324,
          y: frame.y + 156 + Math.floor(idx / 2) * 144,
          width: 304,
          height: 128,
          fill: swatch.fill,
          textColor: swatch.text,
          text: `${idx + 1}. ${tk}`,
        })
      );
    });
    objects.push(
      createDocObject({
        title: `${outline.title} · Notes`,
        content: [
          `# ${outline.title}`,
          outline.overview,
          '',
          '## Action Checklist',
          ...outline.actionItems.map((a) => `- [ ] ${a}`),
        ].join('\n'),
        x: frame.x + frame.width + 44,
        y: frame.y,
        width: 420,
        height: 460,
      })
    );
  } else if (style === 'study-cards') {
    outline.branches.slice(0, 6).forEach((b, idx) => {
      const swatch = STICKY_PALETTE[idx % STICKY_PALETTE.length]!;
      const fx = Math.round(centerX - 480 + (idx % 3) * 336);
      const fy = Math.round(centerY - 200 + Math.floor(idx / 3) * 410);
      const frm = createFrameObject({
        title: `${idx + 1}. ${b.label}`,
        x: fx,
        y: fy,
        width: 296,
        height: 360,
        fill: '#ffffff',
        stroke: '#94a3b8',
      });
      objects.push(frm);
      b.children.slice(0, 3).forEach((child, cIdx) => {
        objects.push(
          createStickyNote({
            x: fx + 20,
            y: fy + 24 + cIdx * 106,
            width: 256,
            height: 92,
            fill: swatch.fill,
            textColor: swatch.text,
            text: child,
          })
        );
      });
    });
  } else {
    // Radial or Horizontal Tree Mind Map
    const isTree = style === 'tree-mindmap';
    const root = createShapeObject({
      shapeKind: 'rounded-rectangle',
      x: Math.round(isTree ? centerX - 380 : centerX - 115),
      y: Math.round(centerY - 40),
      width: 230,
      height: 80,
      fill: '#4f46e5',
      stroke: '#312e81',
      textColor: '#ffffff',
      text: outline.title,
    });
    objects.push(root);

    outline.branches.slice(0, 6).forEach((branch, idx) => {
      const side = isTree ? 1 : idx < Math.ceil(outline.branches.length / 2) ? 1 : -1;
      const row = isTree ? idx : idx % Math.max(1, Math.ceil(outline.branches.length / 2));
      const bX = isTree
        ? root.x + root.width + 90
        : side === 1
          ? root.x + root.width + 110
          : root.x - 110 - 200;
      const bY = Math.round(centerY - 180 + row * 150);
      const bNode = createShapeObject({
        shapeKind: 'rounded-rectangle',
        x: bX,
        y: bY,
        width: 200,
        height: 54,
        fill: '#dbeafe',
        stroke: '#2563eb',
        text: branch.label,
      });
      objects.push(
        bNode,
        createConnectorObject({
          connectorKind: isTree ? 'elbow' : 'curved',
          start: { objectId: root.id, anchor: side === 1 ? 'right' : 'left', x: 0, y: 0 },
          end: { objectId: bNode.id, anchor: side === 1 ? 'left' : 'right', x: 0, y: 0 },
          stroke: '#2563eb',
        })
      );
      branch.children.slice(0, 3).forEach((child, cIdx) => {
        const lNode = createShapeObject({
          shapeKind: 'rounded-rectangle',
          x: side === 1 ? bX + 270 : bX - 270,
          y: bY - 36 + cIdx * 52,
          width: 220,
          height: 44,
          fill: '#eff6ff',
          stroke: '#3b82f6',
          text: child,
          fontSize: 11,
        });
        objects.push(
          lNode,
          createConnectorObject({
            connectorKind: 'curved',
            start: { objectId: bNode.id, anchor: side === 1 ? 'right' : 'left', x: 0, y: 0 },
            end: { objectId: lNode.id, anchor: side === 1 ? 'left' : 'right', x: 0, y: 0 },
            stroke: '#3b82f6',
            endArrow: 'dot',
          })
        );
      });
    });

    if (objects.length === 1) {
      objects.push(
        createTextObject({
          x: centerX,
          y: centerY + 60,
          width: 220,
          text: outline.overview,
        })
      );
    }
  }

  return {
    style,
    engineUsed: 'local',
    summaryText: `Generated ${style} for "${outline.title}" (${outline.branches.length} branches, ${objects.length} objects).`,
    outline,
    objects,
  };
}
