import type {
  BoardObject,
  ConnectorObject,
  FlowExecuteResponse,
  FlowNodeObject,
} from '@openboard/shared';
import { apiClient } from '../api/client';
import { useAiSettingsStore } from '../store/aiSettingsStore';
import { useBoardDocumentStore } from '../store/boardDocumentStore';
import { useCollaborationStore } from '../store/collaborationStore';
import { useDashboardStore } from '../store/dashboardStore';
import { getSearchableTextForObject } from '../store/workshopStore';
import {
  createDocObject,
  createKanbanObject,
  createMatrixObject,
  createPrototypeObject,
  createQuickDiagramObjects,
  createStructuredRecord,
  createTableObject,
  createTimelineObject,
} from './formatFactories';
import {
  createConnectorObject,
  createStickyNote,
  STICKY_PALETTE,
} from './templateObjects';

export function getConnectedUpstreamObjects(
  nodeId: string,
  allObjects: Record<string, BoardObject>
): BoardObject[] {
  const incomingIds = new Set<string>();
  for (const obj of Object.values(allObjects)) {
    if (
      obj.type === 'connector' &&
      obj.end.objectId === nodeId &&
      obj.start.objectId &&
      obj.start.objectId !== nodeId
    ) {
      incomingIds.add(obj.start.objectId);
    }
  }
  const results: BoardObject[] = [];
  for (const srcId of incomingIds) {
    const src = allObjects[srcId];
    if (src) results.push(src);
  }
  return results;
}

export function collectUpstreamContextSnippets(
  nodeId: string,
  allObjects: Record<string, BoardObject>
): string[] {
  const sources = getConnectedUpstreamObjects(nodeId, allObjects);
  const snippets: string[] = [];

  for (const src of sources) {
    if (src.type === 'flow_node') {
      // Pull text from the upstream Flow Node's generated canvas outputs first!
      const generatedTexts = src.lastOutputIds
        .map((oid) => allObjects[oid])
        .filter((o): o is BoardObject => Boolean(o))
        .map((o) => getSearchableTextForObject(o).trim())
        .filter(Boolean);
      if (generatedTexts.length > 0) {
        snippets.push(...generatedTexts);
      } else if (src.prompt.trim()) {
        snippets.push(`${src.title}: ${src.prompt}`);
      }
    } else {
      const text = getSearchableTextForObject(src).trim();
      if (text) snippets.push(text);
    }
  }

  return snippets;
}

/**
 * Traverses connected downstream FlowNodeObjects starting at `startNodeId`
 * in topological execution order (protecting against circular links).
 */
export function getDownstreamFlowChain(
  startNodeId: string,
  allObjects: Record<string, BoardObject>
): FlowNodeObject[] {
  const ordered: FlowNodeObject[] = [];
  const visited = new Set<string>();
  const queue: string[] = [startNodeId];

  const connectors = Object.values(allObjects).filter(
    (o): o is ConnectorObject => o.type === 'connector'
  );

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = allObjects[id];
    if (!node || node.type !== 'flow_node') continue;
    ordered.push(node);

    for (const conn of connectors) {
      if (conn.start.objectId === id && conn.end.objectId) {
        const target = allObjects[conn.end.objectId];
        if (target && target.type === 'flow_node' && !visited.has(target.id)) {
          queue.push(target.id);
        }
      }
    }
  }

  return ordered;
}

function buildOfflineFlowFallback(
  node: FlowNodeObject,
  upstreamContext: string[],
  anchorX: number,
  anchorY: number
): FlowExecuteResponse {
  const points = [
    ...upstreamContext
      .flatMap((s) => s.split(/\n|;/))
      .map((l) => l.replace(/^[-*•#\d.)\s\[\]xX]+/, '').trim())
      .filter((l) => l.length >= 4),
    ...node.prompt
      .split(/\n|[,;]/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4),
  ].slice(0, 6);

  const items =
    points.length >= 3
      ? points
      : [
          `Scope & objectives for ${node.title}`,
          'Design & interactive prototype validation',
          'Implementation & cross-view sync',
          'QA verification & team rollout',
        ];

  const records = items.map((title, idx) =>
    createStructuredRecord({
      title: title.slice(0, 60),
      status: (['todo', 'in_progress', 'review', 'done'] as const)[idx % 4],
      startDay: idx * 3,
      durationDays: 4,
    })
  );

  let objects: BoardObject[] = [];
  switch (node.outputFormat) {
    case 'doc':
      objects = [
        createDocObject({
          title: node.title,
          content: [
            `# ${node.title}`,
            node.prompt,
            '',
            '## Deliverables',
            ...items.map((i, idx) => `- [${idx === 0 ? 'x' : ' '}] ${i}`),
          ].join('\n'),
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'table':
      objects = [
        createTableObject({
          title: `${node.title} · Table`,
          records,
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'kanban':
      objects = [
        createKanbanObject({
          title: `${node.title} · Kanban`,
          records,
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'timeline':
      objects = [
        createTimelineObject({
          title: `${node.title} · Timeline`,
          records,
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'matrix':
      objects = [
        createMatrixObject({
          title: `${node.title} · Matrix`,
          cellNotes: {
            '0-0': items.slice(0, 2),
            '0-1': items.slice(2, 3),
            '1-0': items.slice(3, 4),
            '1-1': items.slice(4, 6),
          },
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'prototype':
      objects = [
        createPrototypeObject({
          title: `${node.title} · Prototype`,
          x: anchorX,
          y: anchorY,
        }),
      ];
      break;
    case 'flowchart':
      objects = createQuickDiagramObjects(anchorX + 220, anchorY + 110);
      break;
    default:
      objects = items.map((text, idx) => {
        const swatch = STICKY_PALETTE[idx % STICKY_PALETTE.length]!;
        return createStickyNote({
          x: anchorX + (idx % 2) * 212,
          y: anchorY + Math.floor(idx / 2) * 164,
          width: 196,
          height: 148,
          fill: swatch.fill,
          textColor: swatch.text,
          text,
        });
      });
      break;
  }

  return {
    outputFormat: node.outputFormat,
    engineUsed: 'local',
    summaryText: `Generated ${node.outputFormat.toUpperCase()} "${node.title}" (local engine).`,
    objects,
  };
}

/**
 * Executes a single Visual AI Flow Node, drops its native editable Format output
 * cleanly below the node, wires an output connector, and stores lastOutputIds.
 */
export async function executeVisualFlowStep(
  nodeId: string,
  boardId: string
): Promise<{ ok: boolean; summary: string; outputIds: string[] }> {
  const docStore = useBoardDocumentStore.getState();
  const node = docStore.objects[nodeId];
  if (!node || node.type !== 'flow_node') {
    return { ok: false, summary: 'Flow step not found.', outputIds: [] };
  }

  // Mark node running
  docStore.updateObject(
    nodeId,
    { status: 'running' },
    { recordHistory: false }
  );

  const latestObjects = useBoardDocumentStore.getState().objects;
  const upstreamContext = collectUpstreamContextSnippets(nodeId, latestObjects);
  const anchorX = Math.round(node.x);
  const anchorY = Math.round(node.y + node.height + 76);

  try {
    let response: FlowExecuteResponse;
    const isConnected =
      useDashboardStore.getState().backendStatus === 'connected';

    if (isConnected) {
      response = await apiClient.executeFlowStep(
        boardId,
        {
          stepTitle: node.title,
          prompt: node.prompt.trim() || node.title,
          outputFormat: node.outputFormat,
          upstreamContext,
          anchorX,
          anchorY,
          providerOverride: useAiSettingsStore
            .getState()
            .getProviderOverride(node.providerMode),
        },
        useCollaborationStore.getState().shareToken
      );
    } else {
      response = buildOfflineFlowFallback(
        node,
        upstreamContext,
        anchorX,
        anchorY
      );
    }

    const created = response.objects;
    const primaryOutput = created.find((o) => o.type !== 'connector') ?? created[0];
    const toAdd: BoardObject[] = [...created];

    if (primaryOutput) {
      toAdd.push(
        createConnectorObject({
          connectorKind: 'curved',
          start: { objectId: nodeId, anchor: 'bottom', x: 0, y: 0 },
          end: { objectId: primaryOutput.id, anchor: 'top', x: 0, y: 0 },
          stroke: '#818cf8',
          strokeWidth: 2,
          endArrow: 'filled-arrow',
          label: 'output',
        })
      );
    }

    const outputIds = created.map((o) => o.id);
    useBoardDocumentStore.getState().applyAtomicBatch(
      toAdd,
      {
        [nodeId]: {
          status: 'completed',
          lastRunAt: new Date().toISOString(),
          lastSummary: response.summaryText,
          lastOutputIds: outputIds,
        },
      },
      primaryOutput ? [primaryOutput.id] : [nodeId]
    );

    return {
      ok: true,
      summary: response.summaryText,
      outputIds,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Flow execution failed';
    useBoardDocumentStore.getState().updateObject(
      nodeId,
      { status: 'error', lastSummary: message },
      { recordHistory: false }
    );
    return { ok: false, summary: message, outputIds: [] };
  }
}

/**
 * Sequentially executes every connected Flow Node downstream from `startNodeId`,
 * passing each step's freshly generated canvas output as live context to the next step.
 */
export async function executeVisualFlowChain(
  startNodeId: string,
  boardId: string
): Promise<{ stepsRun: number; failed: number }> {
  const chain = getDownstreamFlowChain(
    startNodeId,
    useBoardDocumentStore.getState().objects
  );
  let stepsRun = 0;
  let failed = 0;

  for (const step of chain) {
    const res = await executeVisualFlowStep(step.id, boardId);
    if (res.ok) {
      stepsRun += 1;
    } else {
      failed += 1;
      break;
    }
  }

  return { stepsRun, failed };
}
