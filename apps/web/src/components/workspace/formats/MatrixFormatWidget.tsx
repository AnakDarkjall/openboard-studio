import type {
  MatrixObject,
  MatrixPreset,
  ViewportState,
} from '@openboard/shared';
import { Grid2x2, Plus, StickyNote, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { MATRIX_PRESET_CONFIGS } from '../../../utils/formatFactories';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface MatrixFormatWidgetProps {
  object: MatrixObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const PRESET_LIST: MatrixPreset[] = [
  'impact-effort',
  'swot',
  'eisenhower',
  'grid-3x3',
];

export const MatrixFormatWidget: React.FC<MatrixFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const allObjects = useBoardDocumentStore((s) => s.objects);

  const [draftByCell, setDraftByCell] = useState<Record<string, string>>({});
  const editable = canEdit && !object.locked;

  // Auto-detect canvas sticky notes dropped over each matrix quadrant cell
  const droppedStickiesByCell = useMemo(() => {
    const counts: Record<string, number> = {};
    const headerOffsetY = 74;
    const rowLabelOffsetX = 96;
    const gridX = object.x + rowLabelOffsetX;
    const gridY = object.y + headerOffsetY;
    const gridW = Math.max(100, object.width - rowLabelOffsetX);
    const gridH = Math.max(100, object.height - headerOffsetY);
    const rowCount = Math.max(1, object.rows.length);
    const colCount = Math.max(1, object.cols.length);

    for (const candidate of Object.values(allObjects)) {
      if (candidate.type !== 'sticky') continue;
      const cx = candidate.x + candidate.width / 2;
      const cy = candidate.y + candidate.height / 2;
      if (
        cx >= gridX &&
        cx <= gridX + gridW &&
        cy >= gridY &&
        cy <= gridY + gridH
      ) {
        const colIdx = Math.min(
          colCount - 1,
          Math.floor(((cx - gridX) / gridW) * colCount)
        );
        const rowIdx = Math.min(
          rowCount - 1,
          Math.floor(((cy - gridY) / gridH) * rowCount)
        );
        const key = `${rowIdx}-${colIdx}`;
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return counts;
  }, [
    allObjects,
    object.x,
    object.y,
    object.width,
    object.height,
    object.rows.length,
    object.cols.length,
  ]);

  const handlePresetChange = (nextPreset: MatrixPreset) => {
    if (!editable) return;
    const cfg = MATRIX_PRESET_CONFIGS[nextPreset];
    updateObject(
      object.id,
      {
        preset: nextPreset,
        title: cfg.title,
        rows: [...cfg.rows],
        cols: [...cfg.cols],
        quadrantColors: [...cfg.quadrantColors],
        cellNotes: structuredClone(cfg.defaultNotes),
      },
      { recordHistory: true }
    );
  };

  const updateRowLabel = (rowIdx: number, value: string) => {
    const nextRows = [...object.rows];
    nextRows[rowIdx] = value;
    updateObject(object.id, { rows: nextRows }, { recordHistory: false });
  };

  const updateColLabel = (colIdx: number, value: string) => {
    const nextCols = [...object.cols];
    nextCols[colIdx] = value;
    updateObject(object.id, { cols: nextCols }, { recordHistory: false });
  };

  const addCellNote = (cellKey: string) => {
    if (!editable) return;
    const text = (draftByCell[cellKey] ?? '').trim();
    if (!text) return;
    const existing = object.cellNotes[cellKey] ?? [];
    updateObject(
      object.id,
      {
        cellNotes: {
          ...object.cellNotes,
          [cellKey]: [...existing, text],
        },
      },
      { recordHistory: true }
    );
    setDraftByCell((prev) => ({ ...prev, [cellKey]: '' }));
  };

  const removeCellNote = (cellKey: string, noteIdx: number) => {
    if (!editable) return;
    const existing = object.cellNotes[cellKey] ?? [];
    updateObject(
      object.id,
      {
        cellNotes: {
          ...object.cellNotes,
          [cellKey]: existing.filter((_, idx) => idx !== noteIdx),
        },
      },
      { recordHistory: true }
    );
  };

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<Grid2x2 className="h-4 w-4" />}
      accentColor="#f59e0b"
      minWidth={480}
      minHeight={320}
      headerActions={
        <select
          aria-label="Matrix preset"
          disabled={!editable}
          value={object.preset}
          onChange={(e) => handlePresetChange(e.target.value as MatrixPreset)}
          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 outline-none hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          {PRESET_LIST.map((p) => (
            <option key={p} value={p}>
              {MATRIX_PRESET_CONFIGS[p].label}
            </option>
          ))}
        </select>
      }
    >
      <div className="flex h-full flex-col bg-white dark:bg-slate-900">
        {/* Column Headers */}
        <div
          className="grid shrink-0 border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-800/70"
          style={{
            gridTemplateColumns: `96px repeat(${object.cols.length}, minmax(0, 1fr))`,
          }}
        >
          <div className="flex items-center justify-center border-r border-slate-200 px-2 py-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase dark:border-slate-700">
            Axis
          </div>
          {object.cols.map((col, colIdx) => (
            <div
              key={colIdx}
              className="border-r border-slate-200 px-2 py-1.5 last:border-r-0 dark:border-slate-700"
            >
              <input
                type="text"
                aria-label={`Matrix column ${colIdx + 1}`}
                disabled={!editable}
                value={col}
                onChange={(e) => updateColLabel(colIdx, e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                className="w-full bg-transparent text-center text-[11px] font-bold text-slate-700 outline-none focus:text-amber-600 dark:text-slate-200"
              />
            </div>
          ))}
        </div>

        {/* Matrix Grid Rows */}
        <div
          className="grid min-h-0 flex-1 divide-y divide-slate-200 dark:divide-slate-800"
          style={{
            gridTemplateRows: `repeat(${object.rows.length}, minmax(0, 1fr))`,
          }}
        >
          {object.rows.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className="grid min-h-0"
              style={{
                gridTemplateColumns: `96px repeat(${object.cols.length}, minmax(0, 1fr))`,
              }}
            >
              {/* Row Axis Label */}
              <div className="flex items-center justify-center border-r border-slate-200 bg-slate-50/80 px-2 dark:border-slate-800 dark:bg-slate-800/60">
                <input
                  type="text"
                  aria-label={`Matrix row ${rowIdx + 1}`}
                  disabled={!editable}
                  value={row}
                  onChange={(e) => updateRowLabel(rowIdx, e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="w-full bg-transparent text-center text-[11px] font-bold text-slate-700 outline-none focus:text-amber-600 dark:text-slate-200"
                />
              </div>

              {/* Cells */}
              {object.cols.map((_, colIdx) => {
                const cellKey = `${rowIdx}-${colIdx}`;
                const notes = object.cellNotes[cellKey] ?? [];
                const colorIdx = rowIdx * object.cols.length + colIdx;
                const cellBg = object.quadrantColors[colorIdx] ?? '#f8fafc';
                const droppedCount = droppedStickiesByCell[cellKey] ?? 0;

                return (
                  <div
                    key={cellKey}
                    data-testid={`matrix-cell-${cellKey}`}
                    style={{ backgroundColor: cellBg }}
                    className="flex min-h-0 flex-col justify-between gap-1.5 border-r border-slate-200/80 p-2 last:border-r-0 dark:border-slate-700/70"
                  >
                    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                      {droppedCount > 0 && (
                        <div className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          <StickyNote className="h-2.5 w-2.5" />
                          {droppedCount} canvas sticky
                          {droppedCount === 1 ? '' : ' notes'}
                        </div>
                      )}

                      {notes.map((note, noteIdx) => (
                        <div
                          key={`${cellKey}-${noteIdx}`}
                          className="group flex items-start justify-between gap-1.5 rounded-lg border border-slate-200/80 bg-white/95 px-2 py-1 text-[11px] leading-snug font-medium text-slate-800 shadow-2xs"
                        >
                          <span className="break-words">{note}</span>
                          {editable && (
                            <button
                              type="button"
                              aria-label={`Remove matrix item ${note}`}
                              onClick={() => removeCellNote(cellKey, noteIdx)}
                              className="shrink-0 rounded p-0.5 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {editable && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          addCellNote(cellKey);
                        }}
                        className="flex shrink-0 items-center gap-1"
                      >
                        <input
                          type="text"
                          aria-label={`Add item to cell ${rowIdx + 1}-${colIdx + 1}`}
                          placeholder="+ Add item..."
                          value={draftByCell[cellKey] ?? ''}
                          onChange={(e) =>
                            setDraftByCell((prev) => ({
                              ...prev,
                              [cellKey]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => e.stopPropagation()}
                          className="min-w-0 flex-1 rounded-md border border-slate-200/90 bg-white/85 px-1.5 py-0.5 text-[10px] text-slate-800 placeholder:text-slate-400 outline-none focus:border-amber-400 focus:bg-white"
                        />
                        <button
                          type="submit"
                          aria-label={`Submit item to cell ${rowIdx + 1}-${colIdx + 1}`}
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/90 text-slate-500 shadow-2xs hover:bg-amber-500 hover:text-white"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
