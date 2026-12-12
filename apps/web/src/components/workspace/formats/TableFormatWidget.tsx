import {
  isDatasetFormatObject,
  type RecordPriority,
  type RecordStatus,
  type StructuredRecord,
  type TableObject,
  type ViewportState,
} from '@openboard/shared';
import {
  CalendarRange,
  Download,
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
  recordsToCsv,
} from '../../../utils/formatFactories';
import { FormatWidgetFrame } from './FormatWidgetFrame';

interface TableFormatWidgetProps {
  object: TableObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
}

const STATUSES: RecordStatus[] = ['todo', 'in_progress', 'review', 'done'];
const PRIORITIES: RecordPriority[] = ['low', 'medium', 'high', 'urgent'];

export const TableFormatWidget: React.FC<TableFormatWidgetProps> = ({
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

  const updateRow = (
    recordId: string,
    patch: Partial<StructuredRecord>,
    recordHistory = true
  ) => {
    const next = object.records.map((r) =>
      r.id === recordId ? { ...r, ...patch } : r
    );
    syncDatasetRecords(object.datasetId, next, { recordHistory });
  };

  const addRow = () => {
    if (!editable) return;
    const maxStart = object.records.reduce(
      (max, r) => Math.max(max, r.startDay + Math.floor(r.durationDays / 2)),
      0
    );
    const next = [
      ...object.records,
      createStructuredRecord({
        title: `Task #${object.records.length + 1}`,
        startDay: Math.min(20, maxStart + 2),
      }),
    ];
    syncDatasetRecords(object.datasetId, next, { recordHistory: true });
  };

  const removeRow = (recordId: string) => {
    if (!editable) return;
    syncDatasetRecords(
      object.datasetId,
      object.records.filter((r) => r.id !== recordId),
      { recordHistory: true }
    );
  };

  const handleExportCsv = () => {
    const csv = recordsToCsv(object.records);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${object.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'table'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushToast({ title: 'Exported table to CSV', variant: 'success' });
  };

  return (
    <FormatWidgetFrame
      object={object}
      viewport={viewport}
      isSelected={isSelected}
      canEdit={canEdit}
      interactive={interactive}
      icon={<Table2 className="h-4 w-4" />}
      accentColor="#10b981"
      minWidth={520}
      minHeight={240}
      badge={
        linkedCount > 1 ? (
          <span
            data-testid="synced-dataset-badge"
            className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
          >
            <Link2 className="h-2.5 w-2.5" />
            Synced ({linkedCount})
          </span>
        ) : null
      }
      headerActions={
        <>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  spawnLinkedDatasetView(object.id, 'kanban');
                  pushToast({
                    title: 'Created synced Kanban view',
                    description: 'Changes in either Table or Kanban update both live.',
                    variant: 'success',
                  });
                }}
                title="Open synced Kanban view"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Kanban className="h-3 w-3" />
                + Kanban
              </button>
              <button
                type="button"
                onClick={() => {
                  spawnLinkedDatasetView(object.id, 'timeline');
                  pushToast({
                    title: 'Created synced Timeline view',
                    description: 'Dates & statuses stay synced across both views.',
                    variant: 'success',
                  });
                }}
                title="Open synced Timeline view"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <CalendarRange className="h-3 w-3" />
                + Timeline
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            title="Export CSV"
            aria-label="Export table as CSV"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </>
      }
    >
      <div className="flex h-full flex-col">
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="px-3 py-2">Task / Record</th>
                <th className="w-28 px-2 py-2">Status</th>
                <th className="w-24 px-2 py-2">Priority</th>
                <th className="w-24 px-2 py-2">Assignee</th>
                <th className="w-28 px-2 py-2">Due Date</th>
                {editable && <th className="w-8 px-1 py-2" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {object.records.map((rec) => {
                const stMeta = RECORD_STATUS_META[rec.status];
                const prMeta = RECORD_PRIORITY_META[rec.priority];
                return (
                  <tr
                    key={rec.id}
                    className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-1.5">
                      <input
                        type="text"
                        aria-label={`Row title ${rec.title}`}
                        disabled={!editable}
                        value={rec.title}
                        onChange={(e) =>
                          updateRow(rec.id, { title: e.target.value }, false)
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        className="w-full bg-transparent font-medium text-slate-900 outline-none focus:rounded focus:bg-white focus:ring-1 focus:ring-indigo-400 dark:text-slate-100 dark:focus:bg-slate-800"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <select
                        aria-label={`Status for ${rec.title}`}
                        disabled={!editable}
                        value={rec.status}
                        onChange={(e) =>
                          updateRow(rec.id, {
                            status: e.target.value as RecordStatus,
                          })
                        }
                        style={{
                          backgroundColor: stMeta.bg,
                          color: stMeta.text,
                        }}
                        className="w-full cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold outline-none"
                      >
                        {STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {RECORD_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <select
                        aria-label={`Priority for ${rec.title}`}
                        disabled={!editable}
                        value={rec.priority}
                        onChange={(e) =>
                          updateRow(rec.id, {
                            priority: e.target.value as RecordPriority,
                          })
                        }
                        style={{
                          backgroundColor: prMeta.bg,
                          color: prMeta.text,
                        }}
                        className="w-full cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-semibold outline-none"
                      >
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {RECORD_PRIORITY_META[p].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        aria-label={`Assignee for ${rec.title}`}
                        disabled={!editable}
                        value={rec.assignee}
                        onChange={(e) =>
                          updateRow(rec.id, { assignee: e.target.value }, false)
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        className="w-full bg-transparent text-slate-600 outline-none focus:rounded focus:bg-white focus:ring-1 focus:ring-indigo-400 dark:text-slate-300 dark:focus:bg-slate-800"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="date"
                        aria-label={`Due date for ${rec.title}`}
                        disabled={!editable}
                        value={rec.dueDate}
                        onChange={(e) =>
                          updateRow(rec.id, { dueDate: e.target.value })
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        className="font-mono-num w-full bg-transparent text-[11px] text-slate-600 outline-none dark:text-slate-300"
                      />
                    </td>
                    {editable && (
                      <td className="px-1 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(rec.id)}
                          aria-label={`Delete row ${rec.title}`}
                          className="rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer Add Row */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900/80">
          {editable ? (
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Row
            </button>
          ) : (
            <span />
          )}
          <span className="font-mono-num text-[10px] text-slate-400">
            {object.records.length} record{object.records.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </FormatWidgetFrame>
  );
};
