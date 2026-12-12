import {
  isDatasetFormatObject,
  type RecordStatus,
  type StructuredRecord,
  type TimelineObject,
  type ViewportState,
} from '@openboard/shared';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Kanban,
  Link2,
  Minus,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import React from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';
import { useToastStore } from '../../../store/toastStore';
import {
  createStructuredRecord,
  RECORD_STATUS_META,
} from '../../../utils/formatFactories';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface TimelineFormatWidgetProps {
  object: TimelineObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const STATUS_CYCLE: RecordStatus[] = ['todo', 'in_progress', 'review', 'done'];
const HORIZON_OPTIONS = [14, 24, 30, 45];

export const TimelineFormatWidget: React.FC<TimelineFormatWidgetProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
}) => {
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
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
  const horizon = Math.max(7, object.horizonDays || 24);
  const weekCount = Math.ceil(horizon / 7);

  const updateRecord = (
    recordId: string,
    patch: Partial<StructuredRecord>,
    recordHistory = true
  ) => {
    const next = object.records.map((rec) =>
      rec.id === recordId ? { ...rec, ...patch } : rec
    );
    syncDatasetRecords(object.datasetId, next, { recordHistory });
  };

  const cycleStatus = (rec: StructuredRecord) => {
    if (!editable) return;
    const idx = STATUS_CYCLE.indexOf(rec.status);
    const nextStatus = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]!;
    updateRecord(rec.id, { status: nextStatus }, true);
  };

  const shiftBar = (rec: StructuredRecord, delta: number) => {
    if (!editable) return;
    const nextStart = Math.max(0, Math.min(horizon - 1, rec.startDay + delta));
    updateRecord(rec.id, { startDay: nextStart }, true);
  };

  const resizeBar = (rec: StructuredRecord, delta: number) => {
    if (!editable) return;
    const nextDuration = Math.max(
      1,
      Math.min(horizon - rec.startDay, rec.durationDays + delta)
    );
    updateRecord(rec.id, { durationDays: nextDuration }, true);
  };

  const addMilestone = () => {
    if (!editable) return;
    const lastEnd = object.records.reduce(
      (max, r) => Math.max(max, r.startDay + Math.floor(r.durationDays / 2)),
      0
    );
    const nextStart = Math.min(horizon - 3, lastEnd + 2);
    const next = [
      ...object.records,
      createStructuredRecord({
        title: `Milestone #${object.records.length + 1}`,
        startDay: Math.max(0, nextStart),
        durationDays: 4,
      }),
    ];
    syncDatasetRecords(object.datasetId, next, { recordHistory: true });
  };

  const removeMilestone = (recordId: string) => {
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
      icon={<CalendarRange className="h-4 w-4" />}
      accentColor="#8b5cf6"
      minWidth={560}
      minHeight={250}
      badge={
        linkedCount > 1 ? (
          <span
            data-testid="synced-dataset-badge"
            className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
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
                spawnLinkedDatasetView(object.id, 'kanban');
                pushToast({
                  title: 'Created synced Kanban view',
                  variant: 'success',
                });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Kanban className="h-3 w-3" />
              + Kanban
            </button>
          </>
        ) : null
      }
    >
      <div className="flex h-full flex-col">
        {/* Timeline Scale Header */}
        <div className="flex shrink-0 border-b border-slate-200 bg-slate-50/90 text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900">
          <div className="w-52 shrink-0 border-r border-slate-200 px-3 py-2 dark:border-slate-800">
            Milestone / Owner
          </div>
          <div className="relative flex flex-1">
            {Array.from({ length: weekCount }).map((_, idx) => (
              <div
                key={idx}
                className="flex-1 border-r border-slate-200/80 px-2 py-2 last:border-r-0 dark:border-slate-800"
              >
                Week {idx + 1}
              </div>
            ))}
          </div>
        </div>

        {/* Gantt Rows */}
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {object.records.map((rec) => {
            const stMeta = RECORD_STATUS_META[rec.status];
            const clampedStart = Math.max(0, Math.min(horizon - 1, rec.startDay));
            const clampedDuration = Math.max(
              1,
              Math.min(horizon - clampedStart, rec.durationDays)
            );
            const leftPct = (clampedStart / horizon) * 100;
            const widthPct = Math.max(8, (clampedDuration / horizon) * 100);

            return (
              <div
                key={rec.id}
                data-testid={`timeline-row-${rec.id}`}
                className="group flex items-center hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                {/* Task Meta */}
                <div className="flex w-52 shrink-0 items-center gap-1.5 border-r border-slate-100 px-2.5 py-2 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => cycleStatus(rec)}
                    title={`Status: ${stMeta.label} (click to cycle)`}
                    aria-label={`Cycle status for ${rec.title}`}
                    className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white transition-transform hover:scale-125 dark:ring-slate-900"
                    style={{ backgroundColor: stMeta.dot }}
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      aria-label={`Timeline task ${rec.title}`}
                      disabled={!editable}
                      value={rec.title}
                      onChange={(e) =>
                        updateRecord(rec.id, { title: e.target.value }, false)
                      }
                      onKeyDown={(e) => e.stopPropagation()}
                      className="w-full truncate bg-transparent text-xs font-semibold text-slate-900 outline-none focus:text-indigo-600 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span className="truncate">{rec.assignee}</span>
                      <span>·</span>
                      <span style={{ color: stMeta.text }}>{stMeta.label}</span>
                    </div>
                  </div>
                  {editable && (
                    <button
                      type="button"
                      aria-label={`Delete milestone ${rec.title}`}
                      onClick={() => removeMilestone(rec.id)}
                      className="rounded p-0.5 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Gantt Track */}
                <div className="relative h-11 flex-1 px-1">
                  {/* Subtle week gridlines */}
                  <div className="pointer-events-none absolute inset-0 flex">
                    {Array.from({ length: weekCount }).map((_, idx) => (
                      <div
                        key={idx}
                        className="flex-1 border-r border-dashed border-slate-100 last:border-r-0 dark:border-slate-800/80"
                      />
                    ))}
                  </div>

                  {/* Duration Bar */}
                  <div
                    style={{
                      left: `${leftPct}%`,
                      width: `${Math.min(100 - leftPct, widthPct)}%`,
                      backgroundColor: stMeta.bg,
                      borderColor: stMeta.dot,
                      color: stMeta.text,
                    }}
                    className="absolute top-2 bottom-2 flex items-center justify-between gap-1 overflow-hidden rounded-lg border px-1.5 shadow-2xs transition-all"
                  >
                    {editable && (
                      <button
                        type="button"
                        aria-label={`Shift ${rec.title} earlier`}
                        title="Shift start earlier (-1d)"
                        onClick={() => shiftBar(rec, -1)}
                        className="rounded p-0.5 opacity-60 hover:bg-white/70 hover:opacity-100"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                    )}

                    <span className="font-mono-num truncate text-[10px] font-bold">
                      D{clampedStart + 1}–D{clampedStart + clampedDuration} (
                      {clampedDuration}d)
                    </span>

                    {editable && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Shorten ${rec.title}`}
                          title="Shorten duration (-1d)"
                          onClick={() => resizeBar(rec, -1)}
                          className="rounded p-0.5 opacity-60 hover:bg-white/70 hover:opacity-100"
                        >
                          <Minus className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Extend ${rec.title}`}
                          title="Extend duration (+1d)"
                          onClick={() => resizeBar(rec, 1)}
                          className="rounded p-0.5 opacity-60 hover:bg-white/70 hover:opacity-100"
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Shift ${rec.title} later`}
                          title="Shift start later (+1d)"
                          onClick={() => shiftBar(rec, 1)}
                          className="rounded p-0.5 opacity-60 hover:bg-white/70 hover:opacity-100"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Controls */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-slate-50/75 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/80">
          {editable ? (
            <button
              type="button"
              onClick={addMilestone}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-500/15"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Milestone
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500">
              Horizon
              <select
                aria-label="Timeline horizon days"
                disabled={!editable}
                value={horizon}
                onChange={(e) =>
                  updateObject(
                    object.id,
                    { horizonDays: Number(e.target.value) },
                    { recordHistory: true }
                  )
                }
                className="font-mono-num rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {HORIZON_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    {days} days
                  </option>
                ))}
              </select>
            </label>
            <span className="font-mono-num text-[10px] text-slate-400">
              {object.records.length} item{object.records.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
