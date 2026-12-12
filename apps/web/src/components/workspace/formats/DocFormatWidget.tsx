import type { DocObject, ViewportState } from '@openboard/shared';
import {
  CheckSquare,
  Edit3,
  Eye,
  FileText,
  Network,
  StickyNote,
} from 'lucide-react';
import React, { useState } from 'react';
import { useAiSettingsStore } from '../../../store/aiSettingsStore';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useToastStore } from '../../../store/toastStore';
import { useWorkshopStore } from '../../../store/workshopStore';
import { createStickyNote, STICKY_PALETTE } from '../../../utils/templateObjects';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface DocFormatWidgetProps {
  object: DocObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

export const DocFormatWidget: React.FC<DocFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const addObjects = useBoardDocumentStore((s) => s.addObjects);
  const pushToast = useToastStore((s) => s.pushToast);

  const [isEditingMarkdown, setIsEditingMarkdown] = useState(false);

  const lines = object.content.split('\n');
  const wordCount = object.content.trim()
    ? object.content.trim().split(/\s+/).length
    : 0;
  const totalTasks = lines.filter((l) => /^- \[[ xX]\] /.test(l.trim())).length;
  const completedTasks = lines.filter((l) => /^- \[[xX]\] /.test(l.trim())).length;

  const toggleCheckboxLine = (lineIndex: number) => {
    if (!canEdit || object.locked) return;
    const nextLines = [...lines];
    const current = nextLines[lineIndex] ?? '';
    if (/^(\s*- )\[ \] /.test(current)) {
      nextLines[lineIndex] = current.replace(/^(\s*- )\[ \] /, '$1[x] ');
    } else if (/^(\s*- )\[[xX]\] /.test(current)) {
      nextLines[lineIndex] = current.replace(/^(\s*- )\[[xX]\] /, '$1[ ] ');
    }
    updateObject(
      object.id,
      { content: nextLines.join('\n') },
      { recordHistory: true }
    );
  };

  const handleExtractStickies = () => {
    if (!canEdit) return;
    const items = lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith('- '))
      .map((l) => l.replace(/^- (?:\[[ xX]\] )?/, '').trim())
      .filter(Boolean)
      .slice(0, 8);

    if (items.length === 0) {
      pushToast({
        title: 'Add bullet lines ("- item") to extract stickies',
        variant: 'info',
      });
      return;
    }

    const baseX = Math.round(object.x + object.width + 44);
    const baseY = Math.round(object.y);
    const stickies = items.map((text, idx) => {
      const swatch = STICKY_PALETTE[idx % STICKY_PALETTE.length]!;
      return createStickyNote({
        x: baseX + (idx % 2) * 216,
        y: baseY + Math.floor(idx / 2) * 168,
        width: 196,
        height: 148,
        fill: swatch.fill,
        textColor: swatch.text,
        text,
      });
    });
    addObjects(stickies);
    pushToast({
      title: `Extracted ${stickies.length} sticky notes from Doc`,
      variant: 'success',
    });
  };

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<FileText className="h-4 w-4" />}
      accentColor={object.accentColor || '#4f46e5'}
      minWidth={320}
      minHeight={260}
      headerActions={
        <>
          {canEdit && !object.locked && (
            <button
              type="button"
              onClick={() => setIsEditingMarkdown((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {isEditingMarkdown ? (
                <>
                  <Eye className="h-3 w-3" /> Preview
                </>
              ) : (
                <>
                  <Edit3 className="h-3 w-3" /> Edit
                </>
              )}
            </button>
          )}
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  useAiSettingsStore.getState().openDocumentToMindMapWithDraft({
                    title: object.title,
                    text: object.content,
                    sourceKind: 'canvas-doc',
                  });
                  useWorkshopStore.getState().openDrawer('ai');
                }}
                title="Convert this Doc into a Mind Map or Visual Summary"
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/30 dark:bg-slate-800 dark:text-indigo-300"
              >
                <Network className="h-3 w-3" />
                Mind Map
              </button>
              <button
                type="button"
                onClick={handleExtractStickies}
                title="Extract bullet lines as Sticky Notes on canvas"
                className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
              >
                <StickyNote className="h-3 w-3" />
                Extract
              </button>
            </>
          )}
        </>
      }
    >
      <div className="flex h-full flex-col">
        {isEditingMarkdown && canEdit && !object.locked ? (
          <textarea
            aria-label="Doc markdown editor"
            value={object.content}
            onChange={(e) =>
              updateObject(
                object.id,
                { content: e.target.value },
                { recordHistory: false }
              )
            }
            onKeyDown={(e) => e.stopPropagation()}
            className="font-mono-num min-h-0 flex-1 resize-none bg-slate-50/50 p-4 text-xs leading-relaxed text-slate-800 outline-none dark:bg-slate-950/50 dark:text-slate-100"
            placeholder="# Heading&#10;- [ ] Action item&#10;Write collaborative specs..."
          />
        ) : (
          <div
            onDoubleClick={() => canEdit && !object.locked && setIsEditingMarkdown(true)}
            className="flex-1 space-y-1.5 p-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
          >
            {lines.map((line, idx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={idx} className="h-2" />;
              }
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={idx} className="pt-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                    {trimmed.slice(4)}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={idx} className="pt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    {trimmed.slice(3)}
                  </h3>
                );
              }
              if (trimmed.startsWith('# ')) {
                return (
                  <h2
                    key={idx}
                    className="border-b border-slate-100 pt-1 pb-1 text-[15px] font-bold text-slate-900 dark:border-slate-800 dark:text-white"
                  >
                    {trimmed.slice(2)}
                  </h2>
                );
              }
              const taskMatch = trimmed.match(/^- \[([ xX])\] (.*)$/);
              if (taskMatch) {
                const checked = taskMatch[1] !== ' ';
                return (
                  <label
                    key={idx}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!canEdit || object.locked}
                      onChange={() => toggleCheckboxLine(idx)}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-indigo-600"
                    />
                    <span
                      className={
                        checked
                          ? 'text-slate-400 line-through'
                          : 'text-slate-700 dark:text-slate-200'
                      }
                    >
                      {taskMatch[2]}
                    </span>
                  </label>
                );
              }
              if (trimmed.startsWith('- ')) {
                return (
                  <div key={idx} className="flex items-start gap-2 pl-1">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{trimmed.slice(2)}</span>
                  </div>
                );
              }
              return <p key={idx}>{line}</p>;
            })}
          </div>
        )}

        {/* Footer Metadata */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-slate-50/70 px-3.5 py-1.5 text-[10px] text-slate-400 dark:border-slate-800 dark:bg-slate-900/80">
          <span>{wordCount} words</span>
          {totalTasks > 0 && (
            <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
              <CheckSquare className="h-3 w-3" />
              {completedTasks}/{totalTasks} tasks done
            </span>
          )}
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
