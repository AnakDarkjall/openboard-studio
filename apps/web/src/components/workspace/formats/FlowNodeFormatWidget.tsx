import {
  getObjectsBounds,
  type AiProviderMode,
  type FlowNodeObject,
  type FlowOutputFormat,
  type ViewportState,
} from '@openboard/shared';
import {
  ArrowRight,
  CheckCircle2,
  FastForward,
  Focus,
  Loader2,
  Play,
  Plus,
  Workflow,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { AI_PROVIDER_PRESETS } from '../../../store/aiSettingsStore';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useCanvasStore } from '../../../store/canvasStore';
import { useToastStore } from '../../../store/toastStore';
import {
  executeVisualFlowChain,
  executeVisualFlowStep,
  getConnectedUpstreamObjects,
  getDownstreamFlowChain,
} from '../../../utils/flowRunner';
import { createFlowNodeObject } from '../../../utils/formatFactories';
import { createConnectorObject } from '../../../utils/templateObjects';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface FlowNodeFormatWidgetProps {
  object: FlowNodeObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const OUTPUT_FORMATS: { id: FlowOutputFormat; label: string }[] = [
  { id: 'doc', label: 'Doc' },
  { id: 'table', label: 'Table' },
  { id: 'kanban', label: 'Kanban' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'prototype', label: 'Prototype' },
  { id: 'stickies', label: 'Sticky Notes' },
  { id: 'flowchart', label: 'Flowchart' },
  { id: 'mindmap', label: 'Mind Map' },
  { id: 'summary', label: 'Summary' },
];

export const FlowNodeFormatWidget: React.FC<FlowNodeFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const allObjects = useBoardDocumentStore((s) => s.objects);
  const boardId = useBoardDocumentStore((s) => s.boardId) ?? 'local-board';
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const addObjects = useBoardDocumentStore((s) => s.addObjects);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const pushToast = useToastStore((s) => s.pushToast);

  const [isRunningChain, setIsRunningChain] = useState(false);
  const editable = canEdit && !object.locked;

  const upstreamObjects = useMemo(
    () => getConnectedUpstreamObjects(object.id, allObjects),
    [object.id, allObjects]
  );

  const downstreamChain = useMemo(
    () => getDownstreamFlowChain(object.id, allObjects),
    [object.id, allObjects]
  );

  const handleRunStep = async () => {
    if (!canEdit || object.status === 'running') return;
    const res = await executeVisualFlowStep(object.id, boardId);
    pushToast({
      title: res.ok ? 'Flow step completed' : 'Flow step failed',
      description: res.summary,
      variant: res.ok ? 'success' : 'error',
    });
  };

  const handleRunChain = async () => {
    if (!canEdit || isRunningChain || object.status === 'running') return;
    setIsRunningChain(true);
    try {
      const res = await executeVisualFlowChain(object.id, boardId);
      pushToast({
        title: `Flow finished (${res.stepsRun} step${res.stepsRun === 1 ? '' : 's'} executed)`,
        description:
          res.failed > 0
            ? `${res.failed} step encountered an error.`
            : 'All generated Formats are editable right on the canvas.',
        variant: res.failed > 0 ? 'error' : 'success',
      });
    } finally {
      setIsRunningChain(false);
    }
  };

  const handleAddNextStep = () => {
    if (!editable) return;
    const nextNum = downstreamChain.length + 1;
    const nextFormat: FlowOutputFormat =
      object.outputFormat === 'doc'
        ? 'matrix'
        : object.outputFormat === 'matrix'
          ? 'table'
          : 'kanban';
    const nextNode = createFlowNodeObject({
      title: `Step ${nextNum} · Follow-up ${nextFormat.toUpperCase()}`,
      prompt: `Build a structured ${nextFormat} using outputs from "${object.title}"`,
      outputFormat: nextFormat,
      x: Math.round(object.x + object.width + 80),
      y: Math.round(object.y),
      width: object.width,
    });
    const connector = createConnectorObject({
      connectorKind: 'curved',
      start: { objectId: object.id, anchor: 'right', x: 0, y: 0 },
      end: { objectId: nextNode.id, anchor: 'left', x: 0, y: 0 },
      stroke: '#6366f1',
      strokeWidth: 2.5,
      endArrow: 'filled-arrow',
      label: 'context →',
    });
    addObjects([nextNode, connector]);
    pushToast({
      title: 'Added connected Flow step',
      variant: 'success',
    });
  };

  const handleFocusOutputs = () => {
    const outputs = object.lastOutputIds
      .map((id) => allObjects[id])
      .filter((o): o is NonNullable<typeof o> => Boolean(o));
    const bounds = getObjectsBounds(outputs, allObjects);
    if (bounds) {
      fitToContent(bounds);
    }
  };

  const hasOutputs = object.lastOutputIds.some((id) => Boolean(allObjects[id]));

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<Workflow className="h-4 w-4" />}
      accentColor="#4f46e5"
      minWidth={320}
      minHeight={250}
      badge={
        object.status === 'running' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
            <Loader2 className="h-2.5 w-2.5 animate-spin" /> Running
          </span>
        ) : object.status === 'completed' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            <CheckCircle2 className="h-2.5 w-2.5" /> Done
          </span>
        ) : null
      }
      headerActions={
        editable ? (
          <button
            type="button"
            data-testid="flow-add-next-btn"
            onClick={handleAddNextStep}
            title="Append connected downstream Flow Step"
            className="inline-flex items-center gap-0.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300"
          >
            <Plus className="h-3 w-3" /> Next Step
          </button>
        ) : null
      }
    >
      <div className="flex h-full flex-col justify-between gap-2.5 bg-gradient-to-b from-indigo-50/40 to-white p-3 dark:from-indigo-950/20 dark:to-slate-900">
        {/* Port Indicators Bar */}
        <div className="flex items-center justify-between text-[10px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-indigo-500" />
            {upstreamObjects.length > 0
              ? `← ${upstreamObjects.length} connected input${upstreamObjects.length === 1 ? '' : 's'}`
              : 'Input Port (connect any item)'}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400">
            Output <ArrowRight className="h-3 w-3" />
          </span>
        </div>

        {/* Step Prompt Box */}
        <textarea
          aria-label={`Flow prompt for ${object.title}`}
          disabled={!editable}
          value={object.prompt}
          onChange={(e) =>
            updateObject(
              object.id,
              { prompt: e.target.value },
              { recordHistory: false }
            )
          }
          onKeyDown={(e) => e.stopPropagation()}
          rows={3}
          placeholder="Describe what this AI Flow step should generate..."
          className="min-h-0 flex-1 resize-none rounded-xl border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
        />

        {/* Format & Model Selectors (Flow Task Bar) */}
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="mb-0.5 block text-[9px] font-bold tracking-wider text-slate-400 uppercase">
              Output Format
            </span>
            <select
              aria-label={`Output format for ${object.title}`}
              disabled={!editable}
              value={object.outputFormat}
              onChange={(e) =>
                updateObject(
                  object.id,
                  { outputFormat: e.target.value as FlowOutputFormat },
                  { recordHistory: true }
                )
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {OUTPUT_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-0.5 block text-[9px] font-bold tracking-wider text-slate-400 uppercase">
              AI Engine
            </span>
              <select
                aria-label={`AI engine for ${object.title}`}
                disabled={!editable}
                value={object.providerMode}
                onChange={(e) =>
                  updateObject(
                    object.id,
                    { providerMode: e.target.value as AiProviderMode },
                    { recordHistory: true }
                  )
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {AI_PROVIDER_PRESETS.map((preset) => (
                  <option key={preset.mode} value={preset.mode}>
                    {preset.shortLabel}
                  </option>
                ))}
              </select>
          </label>
        </div>

        {/* Last Run Summary / Focus Output */}
        {object.lastSummary && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100/90 px-2.5 py-1 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <span className="truncate">{object.lastSummary}</span>
            {hasOutputs && (
              <button
                type="button"
                onClick={handleFocusOutputs}
                className="inline-flex shrink-0 items-center gap-0.5 font-bold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <Focus className="h-3 w-3" /> View
              </button>
            )}
          </div>
        )}

        {/* Execution Buttons */}
        <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
          <button
            type="button"
            data-testid="flow-run-step-btn"
            disabled={!canEdit || object.status === 'running' || isRunningChain}
            onClick={() => void handleRunStep()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-45 dark:border-indigo-500/30 dark:bg-slate-800 dark:text-indigo-300"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Run Step
          </button>

          {downstreamChain.length > 1 && (
            <button
              type="button"
              data-testid="flow-run-chain-btn"
              disabled={!canEdit || object.status === 'running' || isRunningChain}
              onClick={() => void handleRunChain()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-45"
            >
              {isRunningChain ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FastForward className="h-3.5 w-3.5 fill-current" />
              )}
              Run Flow ({downstreamChain.length})
            </button>
          )}
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
