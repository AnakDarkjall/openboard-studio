import {
  getObjectsBounds,
  hasMinBoardRole,
  screenToWorld,
  type AiActionType,
  type AiGenerateResponse,
  type AiProviderMode,
  type BoardObject,
  type FrameObject,
  type StickyNoteObject,
} from '@openboard/shared';
import {
  BookOpen,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  Loader2,
  Network,
  RotateCcw,
  Settings2,
  Sparkles,
  StickyNote,
} from 'lucide-react';
import React, { useState } from 'react';
import { apiClient, ApiClientError } from '../../api/client';
import {
  AI_PROVIDER_PRESETS,
  getAiPreset,
  useAiSettingsStore,
} from '../../store/aiSettingsStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import {
  createConnectorObject,
  createFrameObject,
  createShapeObject,
  createStickyNote,
  createTextObject,
  STICKY_PALETTE,
} from '../../utils/templateObjects';
import { DocumentToMindMapPanel } from './DocumentToMindMapPanel';

const AI_ACTIONS: Array<{
  id: AiActionType;
  label: string;
  shortDesc: string;
  placeholder: string;
  example: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'mindmap',
    label: 'Mind Map',
    shortDesc: 'Expand a topic or outline into a radial mind map with connectors.',
    placeholder:
      'e.g. Q4 Launch Plan: Product, Engineering, Marketing, Support',
    example: 'Q4 Launch Plan: Product, Engineering, QA, Marketing',
    icon: Network,
  },
  {
    id: 'stickies',
    label: 'Sticky Notes',
    shortDesc: 'Turn notes or a brainstorming brief into color-coded sticky notes.',
    placeholder:
      'e.g. One idea per line, or describe a brainstorming topic...',
    example:
      'Faster onboarding flow\nKeyboard shortcut hints\nExport slide decks to PDF\nReal-time voting templates',
    icon: StickyNote,
  },
  {
    id: 'flowchart',
    label: 'Flowchart',
    shortDesc:
      'Generate process steps, decision diamonds (?), and routed Yes/No arrows.',
    placeholder: 'e.g. User Sign In -> Valid Password? -> Open Dashboard',
    example: 'User Sign In -> Valid Credentials? -> Open Workspace',
    icon: GitBranch,
  },
  {
    id: 'summarize',
    label: 'Summarize',
    shortDesc:
      'Synthesize board stickies & frames into an Executive Summary card.',
    placeholder: 'Optional focus area (e.g. Key risks or next sprint)...',
    example: 'Top themes and immediate action items',
    icon: FileText,
  },
  {
    id: 'cluster',
    label: 'Organize Stickies',
    shortDesc:
      'Group related sticky notes into color-coded themed Frames automatically.',
    placeholder: 'No prompt needed — analyzes selected or all unlocked stickies.',
    example: '',
    icon: Layers,
  },
];

/**
 * Lightweight client-side offline fallback when running without a live backend server.
 */
function runClientOfflineFallback(
  action: AiActionType,
  prompt: string,
  centerX: number,
  centerY: number,
  allObjects: Record<string, BoardObject>,
  selectedIds: string[]
): AiGenerateResponse {
  if (action === 'stickies') {
    const lines = prompt
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim())
      .filter(Boolean);
    const items =
      lines.length >= 2
        ? lines.slice(0, 9)
        : [
            `Goal: ${prompt.trim() || 'Core brainstorming objective'}`,
            'User impact & primary friction point',
            'Fastest MVP slice to validate',
            'Key dependency or risk to mitigate',
          ];
    const objects = items.map((text, idx) => {
      const palette = STICKY_PALETTE[idx % STICKY_PALETTE.length]!;
      return createStickyNote({
        x: Math.round(centerX - 320 + (idx % 3) * 224),
        y: Math.round(centerY - 120 + Math.floor(idx / 3) * 184),
        fill: palette.fill,
        textColor: palette.text,
        text,
      });
    });
    return {
      action,
      engineUsed: 'local',
      summaryText: `Created ${objects.length} sticky notes offline.`,
      objects,
    };
  }

  if (action === 'mindmap') {
    const topic = prompt.trim() || 'Product Strategy';
    const root = createShapeObject({
      shapeKind: 'rounded-rectangle',
      x: Math.round(centerX - 110),
      y: Math.round(centerY - 40),
      width: 220,
      height: 80,
      fill: '#4f46e5',
      stroke: '#3730a3',
      textColor: '#ffffff',
      text: topic,
    });
    const labels = ['Goals', 'Users', 'Features', 'Next Steps'];
    const objects: BoardObject[] = [root];
    labels.forEach((label, idx) => {
      const side = idx < 2 ? 1 : -1;
      const row = idx % 2;
      const br = createShapeObject({
        shapeKind: 'rounded-rectangle',
        x: Math.round(centerX + side * 260 - 90),
        y: Math.round(centerY + (row === 0 ? -100 : 40)),
        width: 180,
        height: 58,
        fill: '#e0e7ff',
        stroke: '#4f46e5',
        text: label,
      });
      const conn = createConnectorObject({
        connectorKind: 'curved',
        start: { objectId: root.id, anchor: side === 1 ? 'right' : 'left', x: 0, y: 0 },
        end: { objectId: br.id, anchor: side === 1 ? 'left' : 'right', x: 0, y: 0 },
        stroke: '#4f46e5',
      });
      objects.push(br, conn);
    });
    return {
      action,
      engineUsed: 'local',
      summaryText: `Generated mind map for "${topic}".`,
      objects,
    };
  }

  if (action === 'flowchart') {
    const parts = prompt
      .split(/(?:\s*->\s*|\r?\n)+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const steps =
      parts.length >= 2
        ? parts.slice(0, 6)
        : ['Start Request', 'Valid Input?', 'Execute & Notify'];
    const objects: BoardObject[] = [
      createTextObject({
        x: Math.round(centerX - 140),
        y: Math.round(centerY - 220),
        width: 280,
        text: 'Workflow Flowchart',
        fontWeight: 'bold',
        textAlign: 'center',
      }),
    ];
    let prevId: string | null = null;
    steps.forEach((label, idx) => {
      const isDec = label.endsWith('?');
      const node = createShapeObject({
        shapeKind: isDec ? 'diamond' : 'rounded-rectangle',
        x: Math.round(centerX - 100),
        y: Math.round(centerY - 150 + idx * 140),
        width: 200,
        height: isDec ? 96 : 68,
        fill: isDec ? '#fef3c7' : '#e0e7ff',
        stroke: isDec ? '#d97706' : '#4f46e5',
        text: label,
      });
      objects.push(node);
      if (prevId) {
        objects.push(
          createConnectorObject({
            connectorKind: 'straight',
            start: { objectId: prevId, anchor: 'bottom', x: 0, y: 0 },
            end: { objectId: node.id, anchor: 'top', x: 0, y: 0 },
          })
        );
      }
      prevId = node.id;
    });
    return {
      action,
      engineUsed: 'local',
      summaryText: `Generated flowchart with ${steps.length} steps.`,
      objects,
    };
  }

  if (action === 'summarize') {
    const pool = Object.values(allObjects).filter(
      (o) =>
        (o.type === 'sticky' || o.type === 'text') &&
        (selectedIds.length === 0 || selectedIds.includes(o.id))
    );
    const frame = createFrameObject({
      title: '✨ Board Summary',
      x: Math.round(centerX + 260),
      y: Math.round(centerY - 180),
      width: 440,
      height: 320,
      fill: '#f5f3ff',
      stroke: '#a78bfa',
    });
    const note = createStickyNote({
      x: frame.x + 24,
      y: frame.y + 24,
      width: 392,
      height: 272,
      fill: '#fef08a',
      text: `Synthesized ${pool.length} board items.\n\nTop highlights:\n${pool
        .slice(0, 4)
        .map((o, i) => `${i + 1}. ${(o.type === 'sticky' || o.type === 'text' ? o.text : '').slice(0, 72)}`)
        .join('\n')}`,
    });
    return {
      action,
      engineUsed: 'local',
      summaryText: `Summarized ${pool.length} board items into a Summary Frame.`,
      objects: [frame, note],
    };
  }

  // cluster fallback
  const stickies = Object.values(allObjects).filter(
    (o): o is StickyNoteObject =>
      o.type === 'sticky' &&
      !o.locked &&
      (selectedIds.length === 0 || selectedIds.includes(o.id))
  );
  if (stickies.length === 0) {
    return {
      action,
      engineUsed: 'local',
      summaryText: 'No unlocked sticky notes found to organize.',
      objects: [],
      patches: {},
      newFrames: [],
      clusters: [],
    };
  }
  const frame: FrameObject = createFrameObject({
    title: 'Organized Ideas',
    x: Math.round(centerX - 240),
    y: Math.round(centerY - 200),
    width: 480,
    height: Math.max(240, Math.ceil(stickies.length / 2) * 184 + 40),
    fill: '#f0fdf4',
    stroke: '#86efac',
  });
  const patches: Record<string, Partial<BoardObject>> = {};
  stickies.forEach((s, idx) => {
    patches[s.id] = {
      x: frame.x + 24 + (idx % 2) * 224,
      y: frame.y + 24 + Math.floor(idx / 2) * 180,
      fill: '#bbf7d0',
    };
  });
  return {
    action,
    engineUsed: 'local',
    summaryText: `Organized ${stickies.length} sticky notes into 1 themed cluster.`,
    objects: [],
    patches,
    newFrames: [frame],
    clusters: [
      {
        frameTitle: frame.title,
        stickyIds: stickies.map((s) => s.id),
        color: '#bbf7d0',
      },
    ],
  };
}

export const AiAssistantPanel: React.FC = () => {
  const boardId = useBoardDocumentStore((s) => s.boardId);
  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const applyAtomicBatch = useBoardDocumentStore((s) => s.applyAtomicBatch);
  const persistNow = useBoardDocumentStore((s) => s.persistNow);
  const undo = useBoardDocumentStore((s) => s.undo);

  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const fitToContent = useCanvasStore((s) => s.fitToContent);

  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const shareToken = useCollaborationStore((s) => s.shareToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');

  const [action, setAction] = useState<AiActionType>('mindmap');
  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState<AiGenerateResponse | null>(null);

  // Shared Multi-Provider Free AI Settings (default: Built-in free offline engine)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const providerMode = useAiSettingsStore((s) => s.mode);
  const providerUrl = useAiSettingsStore((s) => s.baseUrl);
  const providerModel = useAiSettingsStore((s) => s.model);
  const providerApiKey = useAiSettingsStore((s) => s.apiKey);
  const activeTab = useAiSettingsStore((s) => s.activeTab);
  const selectPreset = useAiSettingsStore((s) => s.selectPreset);
  const setProviderUrl = useAiSettingsStore((s) => s.setBaseUrl);
  const setProviderModel = useAiSettingsStore((s) => s.setModel);
  const setProviderApiKey = useAiSettingsStore((s) => s.setApiKey);
  const setActiveTab = useAiSettingsStore((s) => s.setActiveTab);
  const getProviderOverride = useAiSettingsStore((s) => s.getProviderOverride);

  const activePreset = getAiPreset(providerMode);

  const activeMeta = AI_ACTIONS.find((a) => a.id === action) ?? AI_ACTIONS[0]!;
  const stickyCount = Object.values(objects).filter(
    (o) => o.type === 'sticky' && !o.locked
  ).length;

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !boardId || isRunning) return;

    setIsRunning(true);
    const center = screenToWorld(
      { x: stageSize.width / 2, y: stageSize.height / 2 },
      viewport
    );

    try {
      let result: AiGenerateResponse;

      if (backendStatus === 'connected') {
        // Ensure latest canvas edits are flushed before summarize/cluster reads DB
        if (action === 'summarize' || action === 'cluster') {
          await persistNow();
        }
        result = await apiClient.generateBoardAi(
          boardId,
          {
            action,
            prompt: prompt.trim() || undefined,
            centerX: Math.round(center.x),
            centerY: Math.round(center.y),
            selectedIds: selectedIds.length > 0 ? selectedIds : undefined,
            providerOverride: getProviderOverride(),
          },
          shareToken
        );
      } else {
        result = runClientOfflineFallback(
          action,
          prompt,
          center.x,
          center.y,
          objects,
          selectedIds
        );
      }

      const additions: BoardObject[] = [
        ...(result.newFrames ?? []),
        ...result.objects,
      ];
      const patches = result.patches ?? {};

      if (additions.length > 0 || Object.keys(patches).length > 0) {
        applyAtomicBatch(additions, patches);

        // Fit viewport cleanly around generated / organized items
        const nextMap = useBoardDocumentStore.getState().objects;
        const focusIds = [
          ...additions.map((o) => o.id),
          ...Object.keys(patches),
        ];
        const focusList = focusIds
          .map((id) => nextMap[id])
          .filter((o): o is BoardObject => Boolean(o));
        const bounds = getObjectsBounds(focusList, nextMap);
        if (bounds) {
          fitToContent({
            minX: bounds.minX - 24,
            minY: bounds.minY - 40,
            maxX: bounds.maxX + 24,
            maxY: bounds.maxY + 24,
          });
        }
      }

      setLastResult(result);
      pushToast({
        title: result.summaryText || 'AI action completed',
        description: result.fallbackNotice,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title:
          err instanceof ApiClientError
            ? err.message
            : 'Could not run AI action',
        variant: 'error',
      });
    } finally {
      setIsRunning(false);
    }
  };

  if (!canEdit) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
        AI board generation requires Editor permission.
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Header & Optional Provider Settings Toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-indigo-500" />
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Optional AI Studio
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          aria-expanded={settingsOpen}
          aria-label="AI provider settings"
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
            settingsOpen
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200'
              : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Settings2 className="h-3 w-3" />
          <span>{activePreset.shortLabel}</span>
        </button>
      </div>

      {/* Collapsible Multi-Provider Free AI Hub */}
      {settingsOpen && (
        <div
          data-testid="ai-provider-hub"
          className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/70"
        >
          <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
            Default <strong>100% gratis &amp; offline</strong>. Bisa juga hubungkan API gratis (<strong>Google Gemini</strong>, <strong>OpenRouter Free / DeepSeek</strong>, <strong>Groq</strong>, <strong>Ollama</strong>) atau BYOK (<strong>ChatGPT / Claude</strong>):
          </p>

          {/* 1-Click Preset Chips */}
          <div className="flex flex-wrap gap-1">
            {AI_PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.mode}
                type="button"
                data-testid={`ai-preset-${preset.mode}`}
                onClick={() => selectPreset(preset.mode)}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  providerMode === preset.mode
                    ? 'bg-indigo-600 text-white'
                    : preset.isFreeTier
                      ? 'border border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
          </div>

          <select
            aria-label="AI provider mode"
            value={providerMode}
            onChange={(e) => selectPreset(e.target.value as AiProviderMode)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {AI_PROVIDER_PRESETS.map((preset) => (
              <option key={preset.mode} value={preset.mode}>
                {preset.label} ({preset.badge})
              </option>
            ))}
          </select>

          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {activePreset.helperText}
            {activePreset.keyHintUrl && (
              <>
                {' '}
                <a
                  href={activePreset.keyHintUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Get free key <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </>
            )}
          </p>

          {providerMode !== 'local' && (
            <div className="space-y-1.5 pt-0.5">
              <input
                type="url"
                aria-label="Provider endpoint URL"
                value={providerUrl}
                onChange={(e) => setProviderUrl(e.target.value)}
                placeholder={activePreset.defaultBaseUrl || 'https://your-llm-host/v1'}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                aria-label="Model name"
                value={providerModel}
                onChange={(e) => setProviderModel(e.target.value)}
                placeholder={`Model (e.g. ${activePreset.defaultModel})`}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none dark:border-slate-700 dark:bg-slate-900"
              />
              {providerMode !== 'ollama' && (
                <input
                  type="password"
                  aria-label="Optional API key"
                  value={providerApiKey}
                  onChange={(e) => setProviderApiKey(e.target.value)}
                  placeholder={
                    activePreset.needsApiKey
                      ? `Paste ${activePreset.shortLabel} API key (memory only)`
                      : 'Optional API key (kept in memory only)'
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* Top Mode Switcher: Quick AI vs Doc/PDF -> Mind Map */}
      <div
        role="tablist"
        aria-label="AI Studio mode"
        className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'quick'}
          data-testid="ai-tab-quick"
          onClick={() => setActiveTab('quick')}
          className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === 'quick'
              ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
          }`}
        >
          <Sparkles className="h-3 w-3" />
          Quick AI
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'document'}
          data-testid="ai-tab-document"
          onClick={() => setActiveTab('document')}
          className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-colors ${
            activeTab === 'document'
              ? 'bg-white text-indigo-600 shadow-2xs dark:bg-slate-900 dark:text-indigo-400'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
          }`}
        >
          <BookOpen className="h-3 w-3" />
          PDF / Doc Map
        </button>
      </div>

      {activeTab === 'document' ? (
        <DocumentToMindMapPanel />
      ) : (
        <>

      {/* Action Selector Grid */}
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="AI generator mode">
        {AI_ACTIONS.map(({ id, label, icon: Icon }) => {
          const active = action === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setAction(id)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition-all ${
                id === 'cluster' ? 'col-span-2' : ''
              } ${
                active
                  ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Prompt Form */}
      <form onSubmit={handleRun} className="space-y-2.5">
        <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
          {activeMeta.shortDesc}
        </p>

        {action !== 'cluster' && (
          <div className="space-y-1.5">
            <textarea
              rows={3}
              aria-label="AI prompt input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder={activeMeta.placeholder}
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {activeMeta.example && (
              <button
                type="button"
                onClick={() => setPrompt(activeMeta.example)}
                className="text-[10px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Use sample prompt
              </button>
            )}
          </div>
        )}

        {(action === 'summarize' || action === 'cluster') && (
          <div className="rounded-lg bg-slate-100/80 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Scope:{' '}
            <strong>
              {selectedIds.length > 0
                ? `${selectedIds.length} selected object${selectedIds.length === 1 ? '' : 's'}`
                : action === 'cluster'
                  ? `All ${stickyCount} unlocked sticky note${stickyCount === 1 ? '' : 's'}`
                  : `All ${Object.keys(objects).length} board objects`}
            </strong>
          </div>
        )}

        <button
          type="submit"
          disabled={isRunning || (action === 'cluster' && stickyCount === 0)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-45"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Generating...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {action === 'cluster'
                  ? 'Organize Sticky Notes'
                  : action === 'summarize'
                    ? 'Summarize onto Canvas'
                    : `Generate ${activeMeta.label}`}
              </span>
            </>
          )}
        </button>
      </form>

      {/* Last Result Preview + Atomic Undo */}
      {lastResult && (
        <div
          data-testid="ai-result-card"
          className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[9px] font-bold text-white uppercase">
              {lastResult.engineUsed === 'local'
                ? 'Local Engine'
                : lastResult.engineUsed}
            </span>
            <button
              type="button"
              onClick={undo}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          </div>
          {lastResult.summaryText && (
            <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
              {lastResult.summaryText}
            </p>
          )}
          {lastResult.fallbackNotice && (
            <p className="text-[10px] text-amber-700 dark:text-amber-300">
              {lastResult.fallbackNotice}
            </p>
          )}
          {lastResult.clusters && lastResult.clusters.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {lastResult.clusters.map((cl) => (
                <span
                  key={cl.frameTitle}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cl.color }}
                  />
                  {cl.frameTitle} ({cl.stickyIds.length})
                </span>
              ))}
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
};
