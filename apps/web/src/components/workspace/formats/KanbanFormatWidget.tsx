import {
  isDatasetFormatObject,
  type KanbanObject,
  type RecordStatus,
  type ViewportState,
} from '@openboard/shared';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Kanban,
  Link2,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import React from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useToastStore } from '../../../store/toastStore';
import {
  createStructuredRecord,
  RECORD_PRIORITY_META,
  RECORD_STATUS_META,
} from '../../../utils/formatFactories';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface KanbanFormatWidgetProps {
  object: KanbanObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const COLUMNS: RecordStatus[] = ['todo', 'in_progress', 'review', 'done'];

export const KanbanFormatWidget: React.FC<KanbanFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const syncDatasetRecords = useBoardDocumentStore((s) => s.syncDatasetRecords);
  const spawnLinkedDatasetView = useBoardDocumentStore(
    (s) => s.spawnLinkedDatasetView
  );
  const linkedCount = useBoardDocumentStore(
    (s) =>
      Object.values(s.objects).filter(
        (o) => isDatasetFormatObject(o) && o.datasetId === object.datasetId
      ).length
  );
  const pushToast = useToastStore((s) => s.pushToast);

  const editable = canEdit && !object.locked;

  const moveCard = (recordId: string, dir: -1 | 1) => {
    if (!editable) return;
    const next = object.records.map((rec) => {
      if (rec.id !== recordId) return rec;
      const curIdx = COLUMNS.indexOf(rec.status);
      const nextIdx = Math.max(0, Math.min(COLUMNS.length - 1, curIdx + dir));
      return { ...rec, status: COLUMNS[nextIdx]! };
    });
    syncDatasetRecords(object.datasetId, next, { recordHistory: true });
  };

  const addCardToColumn = (status: RecordStatus) => {
    if (!editable) return;
    const next = [
      ...object.records,
      createStructuredRecord({
        title: 'New Kanban Card',
        status,
      }),
    ];
    syncDatasetRecords(object.datasetId, next, { recordHistory: true });
  };

  const updateCardTitle = (recordId: string, title: string) => {
    const next = object.records.map((r) =>
      r.id === recordId ? { ...r, title } : r
    );
    syncDatasetRecords(object.datasetId, next, { recordHistory: false });
  };

  const deleteCard = (recordId: string) => {
    if (!editable) return;
    syncDatasetRecords(
      object.datasetId,
      object.records.filter((r) => r.id !== recordId),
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
      icon={<Kanban className="h-4 w-4" />}
      accentColor="#0ea5e9"
      minWidth={600}
      minHeight={300}
      badge={
        linkedCount > 1 ? (
          <span
            data-testid="synced-dataset-badge"
            className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Link2 className="h-2.5 w-2.5" />
            Synced ({linkedCount})
          </span>
        ) : null
      }
      headerActions={
        canEdit ? (
          <>
            <button
              type="button"
              onClick={() => {
                spawnLinkedDatasetView(object.id, 'table');
                pushToast({
                  title: 'Created synced Table view',
                  variant: 'success',
                });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Table2 className="h-3 w-3" />
              + Table
            </button>
            <button
              type="button"
              onClick={() => {
                spawnLinkedDatasetView(object.id, 'timeline');
                pushToast({
                  title: 'Created synced Timeline view',
                  variant: 'success',
                });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <CalendarRange className="h-3 w-3" />
              + Timeline
            </button>
          </>
        ) : null
      }
    >
      <div className="grid h-full grid-cols-4 gap-2.5 bg-slate-50/70 p-3 dark:bg-slate-950/60">
        {COLUMNS.map((status, colIdx) => {
          const meta = RECORD_STATUS_META[status];
          const cards = object.records.filter((r) => r.status === status);

          return (
            <div
              key={status}
              data-testid={`kanban-col-${status}`}
              className="flex min-h-0 flex-col rounded-xl border border-slate-200/80 bg-white/85 p-2 dark:border-slate-800 dark:bg-slate-900/80"
            >
              {/* Column Header */}
              <div className="mb-2 flex items-center justify-between gap-1 px-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: meta.dot }}
                  />
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    {meta.label}
                  </span>
                </div>
                <span className="font-mono-num rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {cards.length}
                </span>
              </div>

              {/* Cards Stack */}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                {cards.map((card) => {
                  const prMeta = RECORD_PRIORITY_META[card.priority];
                  return (
                    <div
                      key={card.id}
                      className="group rounded-xl border border-slate-200/90 bg-white p-2 shadow-2xs transition-colors hover:border-indigo-300 dark:border-slate-700/80 dark:bg-slate-800/80"
                    >
                      <input
                        type="text"
                        aria-label={`Card title ${card.title}`}
                        disabled={!editable}
                        value={card.title}
                        onChange={(e) => updateCardTitle(card.id, e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="w-full bg-transparent text-xs font-semibold text-slate-900 outline-none focus:text-indigo-600 dark:text-slate-100"
                      />
                      <div className="mt-1.5 flex items-center justify-between gap-1">
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[9px] font-bold"
                          style={{
                            backgroundColor: prMeta.bg,
                            color: prMeta.text,
                          }}
                        >
                          {prMeta.label}
                        </span>
                        <span className="truncate text-[10px] text-slate-400">
                          {card.assignee}
                        </span>
                      </div>

                      {editable && (
                        <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 dark:border-slate-700/70">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={colIdx === 0}
                              aria-label={`Move ${card.title} left`}
                              onClick={() => moveCard(card.id, -1)}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-700"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={colIdx === COLUMNS.length - 1}
                              aria-label={`Move ${card.title} right`}
                              onClick={() => moveCard(card.id, 1)}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-slate-700"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete card ${card.title}`}
                            onClick={() => deleteCard(card.id)}
                            className="rounded p-0.5 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {editable && (
                <button
                  type="button"
                  onClick={() => addCardToColumn(status)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-200 py-1 text-[10px] font-semibold text-slate-500 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-400"
                >
                  <Plus className="h-3 w-3" /> Add card
                </button>
              )}
            </div>
          );
        })}
      </div>
    </FormatWidgetFrame>
  );
};
