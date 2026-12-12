import {
  findFrameContainedObjectIds,
  getObjectBounds,
  hasMinBoardRole,
  isInteractiveFormatObject,
  type BoardObject,
  type FrameObject,
} from '@openboard/shared';
import {
  AppWindow,
  ArrowDownToLine,
  ArrowUpRight,
  ArrowUpToLine,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Film,
  Folder,
  Frame,
  Globe,
  GripVertical,
  Group,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  PenTool,
  Search,
  Shapes,
  StickyNote,
  Trash2,
  Type,
  Ungroup,
  Unlock,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';

type LayerFilterKind =
  | 'all'
  | 'frame'
  | 'image'
  | 'text'
  | 'sticky'
  | 'shape'
  | 'freehand'
  | 'connector';

const LAYER_FILTERS: { id: LayerFilterKind; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'frame', label: 'Frame' },
  { id: 'image', label: 'Gambar' },
  { id: 'text', label: 'Teks' },
  { id: 'sticky', label: 'Sticky' },
  { id: 'shape', label: 'Shape' },
  { id: 'freehand', label: 'Pen' },
  { id: 'connector', label: 'Konektor' },
];

export function getLayerDisplayName(obj: BoardObject): string {
  if (obj.layerName && obj.layerName.trim()) {
    return obj.layerName.trim();
  }
  switch (obj.type) {
    case 'frame':
      return obj.title?.trim() || 'Frame';
    case 'sticky': {
      const firstLine = obj.text.split('\n')[0]?.trim();
      return firstLine ? firstLine.slice(0, 32) : 'Sticky Note';
    }
    case 'text': {
      const firstLine = obj.text.split('\n')[0]?.trim();
      return firstLine ? firstLine.slice(0, 32) : 'Text Box';
    }
    case 'image':
      return obj.alt?.trim() || (obj.isAnimated ? 'Animated GIF' : 'Image');
    case 'shape': {
      const label = obj.text?.trim();
      if (label) return label.slice(0, 28);
      return (
        obj.shapeKind.charAt(0).toUpperCase() +
        obj.shapeKind.slice(1).replace('-', ' ')
      );
    }
    case 'connector':
      return obj.label?.trim() || `Connector (${obj.connectorKind})`;
    case 'freehand': {
      const modeNames: Record<string, string> = {
        pen: 'Pen Stroke',
        highlighter: 'Highlighter',
        calligraphy: 'Calligraphy',
        marker: 'Marker',
        neon: 'Neon Stroke',
        dashed: 'Dashed Sketch',
      };
      return modeNames[obj.mode] ?? 'Freehand';
    }
    default:
      if (isInteractiveFormatObject(obj)) {
        return obj.title?.trim() || obj.type.toUpperCase();
      }
      return 'Layer';
  }
}

function getLayerAccentDot(obj: BoardObject): string | null {
  switch (obj.type) {
    case 'sticky':
      return obj.fill;
    case 'shape':
      return obj.fill !== 'transparent' ? obj.fill : obj.stroke;
    case 'text':
      return obj.textColor;
    case 'connector':
      return obj.stroke;
    case 'freehand':
      return obj.stroke;
    case 'frame':
      return obj.stroke;
    default:
      return null;
  }
}

function LayerTypeIcon({ obj }: { obj: BoardObject }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (obj.type) {
    case 'frame':
      return <Frame className={`${cls} text-indigo-500`} />;
    case 'image':
      return <ImageIcon className={`${cls} text-emerald-500`} />;
    case 'sticky':
      return <StickyNote className={`${cls} text-amber-500`} />;
    case 'text':
      return <Type className={`${cls} text-sky-500`} />;
    case 'shape':
      return <Shapes className={`${cls} text-violet-500`} />;
    case 'connector':
      return <ArrowUpRight className={`${cls} text-cyan-500`} />;
    case 'freehand':
      return <PenTool className={`${cls} text-rose-500`} />;
    case 'browser':
      return <Globe className={`${cls} text-sky-500`} />;
    case 'video':
      return <Film className={`${cls} text-rose-500`} />;
    case 'desktop_app':
      return <AppWindow className={`${cls} text-violet-500`} />;
    default:
      return <LayoutGrid className={`${cls} text-slate-500`} />;
  }
}

interface TreeGroupNode {
  kind: 'group';
  groupId: string;
  children: BoardObject[];
  maxZ: number;
}

interface TreeFrameNode {
  kind: 'frame';
  frame: FrameObject;
  children: BoardObject[];
  maxZ: number;
}

interface TreeItemNode {
  kind: 'item';
  obj: BoardObject;
  maxZ: number;
}

type LayerTreeNode = TreeFrameNode | TreeGroupNode | TreeItemNode;

export const LayersPanel: React.FC = () => {
  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const setSelection = useBoardDocumentStore((s) => s.setSelection);
  const selectObject = useBoardDocumentStore((s) => s.selectObject);
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const reorderLayer = useBoardDocumentStore((s) => s.reorderLayer);
  const reorderObjectRelative = useBoardDocumentStore(
    (s) => s.reorderObjectRelative
  );
  const setObjectsVisibility = useBoardDocumentStore(
    (s) => s.setObjectsVisibility
  );
  const groupSelection = useBoardDocumentStore((s) => s.groupSelection);
  const ungroupSelection = useBoardDocumentStore((s) => s.ungroupSelection);
  const duplicateSelection = useBoardDocumentStore((s) => s.duplicateSelection);
  const deleteObjects = useBoardDocumentStore((s) => s.deleteObjects);

  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const openExportDialog = useCanvasStore((s) => s.openExportDialog);
  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');

  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<LayerFilterKind>('all');
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'above' | 'below';
  } | null>(null);

  const allObjectsDesc = useMemo(
    () => Object.values(objects).sort((a, b) => b.zIndex - a.zIndex),
    [objects]
  );

  const hiddenIds = useMemo(
    () => allObjectsDesc.filter((o) => o.hidden).map((o) => o.id),
    [allObjectsDesc]
  );

  const isFiltered = query.trim().length > 0 || filterKind !== 'all';

  // Flat filtered list when searching or filtering by type
  const filteredFlat = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allObjectsDesc.filter((obj) => {
      if (filterKind !== 'all' && obj.type !== filterKind) return false;
      if (!q) return true;
      const name = getLayerDisplayName(obj).toLowerCase();
      return name.includes(q) || obj.type.includes(q);
    });
  }, [allObjectsDesc, query, filterKind]);

  // Hierarchical tree (Frames -> contained children, Groups -> members, + top-level objects)
  const treeNodes = useMemo<LayerTreeNode[]>(() => {
    if (isFiltered) {
      return filteredFlat.map((obj) => ({
        kind: 'item',
        obj,
        maxZ: obj.zIndex,
      }));
    }

    const frames = allObjectsDesc.filter(
      (o): o is FrameObject => o.type === 'frame'
    );
    const assignedToFrame = new Set<string>();
    const frameChildMap = new Map<string, BoardObject[]>();

    for (const frame of frames) {
      const contained = findFrameContainedObjectIds(frame, objects).filter(
        (id) => !assignedToFrame.has(id) && objects[id]?.type !== 'frame'
      );
      const childObjs = contained
        .map((id) => objects[id]!)
        .filter(Boolean)
        .sort((a, b) => b.zIndex - a.zIndex);
      for (const ch of childObjs) {
        assignedToFrame.add(ch.id);
      }
      frameChildMap.set(frame.id, childObjs);
    }

    const nodes: LayerTreeNode[] = [];
    const groupedSeen = new Set<string>();

    for (const obj of allObjectsDesc) {
      if (obj.type === 'frame') {
        const children = frameChildMap.get(obj.id) ?? [];
        const maxZ = children.reduce(
          (m, c) => Math.max(m, c.zIndex),
          obj.zIndex
        );
        nodes.push({ kind: 'frame', frame: obj, children, maxZ });
        continue;
      }

      if (assignedToFrame.has(obj.id)) {
        continue;
      }

      if (obj.groupId) {
        if (groupedSeen.has(obj.groupId)) continue;
        groupedSeen.add(obj.groupId);
        const members = allObjectsDesc.filter(
          (o) => o.groupId === obj.groupId && !assignedToFrame.has(o.id)
        );
        if (members.length > 1) {
          nodes.push({
            kind: 'group',
            groupId: obj.groupId,
            children: members,
            maxZ: members[0]!.zIndex,
          });
          continue;
        }
      }

      nodes.push({ kind: 'item', obj, maxZ: obj.zIndex });
    }

    return nodes.sort((a, b) => b.maxZ - a.maxZ);
  }, [allObjectsDesc, filteredFlat, isFiltered, objects]);

  const toggleCollapse = (key: string) => {
    setCollapsedNodes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const focusLayer = (obj: BoardObject) => {
    setSelection([obj.id]);
    const b = getObjectBounds(obj, objects);
    centerOnWorldPoint({
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    });
  };

  const startRename = (obj: BoardObject) => {
    if (!canEdit) return;
    setEditingId(obj.id);
    setRenameDraft(getLayerDisplayName(obj));
  };

  const commitRename = (objId: string) => {
    const trimmed = renameDraft.trim();
    updateObject(
      objId,
      { layerName: trimmed || undefined },
      { recordHistory: true }
    );
    setEditingId(null);
  };

  const handleRowDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    objId: string
  ) => {
    if (!canEdit) return;
    setDraggedId(objId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', objId);
  };

  const handleRowDragOver = (
    e: React.DragEvent<HTMLDivElement>,
    targetId: string
  ) => {
    if (!draggedId || draggedId === targetId) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'above' | 'below' =
      e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    setDropIndicator({ targetId, position });
  };

  const handleRowDrop = (
    e: React.DragEvent<HTMLDivElement>,
    targetId: string
  ) => {
    e.preventDefault();
    const srcId = draggedId || e.dataTransfer.getData('text/plain');
    if (srcId && srcId !== targetId && dropIndicator) {
      reorderObjectRelative(srcId, targetId, dropIndicator.position);
    }
    setDraggedId(null);
    setDropIndicator(null);
  };

  const renderObjectRow = (
    obj: BoardObject,
    depth = 0,
    expandMeta?: { isExpanded: boolean; count: number; onToggle: () => void }
  ) => {
    const isSelected = selectedIds.includes(obj.id);
    const isEditing = editingId === obj.id;
    const accentDot = getLayerAccentDot(obj);
    const isDropAbove =
      dropIndicator?.targetId === obj.id && dropIndicator.position === 'above';
    const isDropBelow =
      dropIndicator?.targetId === obj.id && dropIndicator.position === 'below';

    return (
      <div
        key={obj.id}
        data-testid={`layer-row-${obj.id}`}
        data-layer-hidden={obj.hidden ? 'true' : 'false'}
        data-layer-locked={obj.locked ? 'true' : 'false'}
        draggable={canEdit && !isEditing}
        onDragStart={(e) => handleRowDragStart(e, obj.id)}
        onDragOver={(e) => handleRowDragOver(e, obj.id)}
        onDragLeave={() => {
          if (dropIndicator?.targetId === obj.id) setDropIndicator(null);
        }}
        onDrop={(e) => handleRowDrop(e, obj.id)}
        onDragEnd={() => {
          setDraggedId(null);
          setDropIndicator(null);
        }}
        onClick={(e) => {
          const additive = e.shiftKey || e.metaKey || e.ctrlKey;
          selectObject(obj.id, additive);
        }}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        className={`group relative flex items-center gap-1.5 rounded-lg py-1.5 pr-1.5 text-xs transition-colors select-none ${
          isSelected
            ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-100 dark:ring-indigo-500/40'
            : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/80'
        } ${obj.hidden ? 'opacity-50' : ''} ${
          draggedId === obj.id ? 'opacity-40' : ''
        }`}
      >
        {/* Drag drop position indicator */}
        {isDropAbove && (
          <div className="pointer-events-none absolute -top-0.5 right-1 left-1 h-0.5 rounded-full bg-indigo-500" />
        )}
        {isDropBelow && (
          <div className="pointer-events-none absolute right-1 -bottom-0.5 left-1 h-0.5 rounded-full bg-indigo-500" />
        )}

        {/* Drag grip */}
        {canEdit && (
          <GripVertical className="h-3 w-3 shrink-0 cursor-grab text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-600" />
        )}

        {/* Expand chevron for Frame rows */}
        {expandMeta ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              expandMeta.onToggle();
            }}
            aria-label={expandMeta.isExpanded ? 'Collapse frame' : 'Expand frame'}
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700"
          >
            {expandMeta.isExpanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="w-1 shrink-0" />
        )}

        <LayerTypeIcon obj={obj} />

        {accentDot && (
          <span
            className="h-2 w-2 shrink-0 rounded-full border border-black/15"
            style={{ backgroundColor: accentDot }}
          />
        )}

        {/* Name or inline rename input */}
        <div className="min-w-0 flex-1">
          {isEditing ? (
            <input
              type="text"
              data-testid={`layer-rename-input-${obj.id}`}
              value={renameDraft}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(obj.id)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitRename(obj.id);
                if (e.key === 'Escape') setEditingId(null);
              }}
              className="w-full rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={(e) => {
                e.stopPropagation();
                startRename(obj);
              }}
              title="Klik untuk pilih • Double-click untuk ganti nama layer"
              className="block w-full truncate text-left text-[11px] font-medium"
            >
              {getLayerDisplayName(obj)}
            </button>
          )}
        </div>

        {expandMeta && expandMeta.count > 0 && (
          <span className="font-mono-num rounded bg-slate-200/70 px-1 py-0.2 text-[9px] font-semibold text-slate-500 dark:bg-slate-700 dark:text-slate-300">
            {expandMeta.count}
          </span>
        )}

        {/* Row Quick Actions: Focus, Export, Lock, Eye (Hide/Show) */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Fokus kamera ke layer"
            aria-label={`Focus ${getLayerDisplayName(obj)}`}
            onClick={(e) => {
              e.stopPropagation();
              focusLayer(obj);
            }}
            className="rounded p-1 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-200/70 hover:text-indigo-600 dark:hover:bg-slate-700"
          >
            <Crosshair className="h-3 w-3" />
          </button>
          <button
            type="button"
            data-testid={`layer-export-btn-${obj.id}`}
            title={
              obj.type === 'frame'
                ? 'Export Frame ini'
                : 'Export layer ini'
            }
            aria-label={`Export ${getLayerDisplayName(obj)}`}
            onClick={(e) => {
              e.stopPropagation();
              if (obj.type === 'frame') {
                openExportDialog({ scope: 'frame', frameId: obj.id });
              } else {
                openExportDialog({ scope: 'layers', layerIds: [obj.id] });
              }
            }}
            className="rounded p-1 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-200/70 hover:text-emerald-600 dark:hover:bg-slate-700"
          >
            <Download className="h-3 w-3" />
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                data-testid={`layer-lock-btn-${obj.id}`}
                title={obj.locked ? 'Buka kunci layer' : 'Kunci layer'}
                aria-label={obj.locked ? 'Unlock layer' : 'Lock layer'}
                onClick={(e) => {
                  e.stopPropagation();
                  updateObject(
                    obj.id,
                    { locked: !obj.locked },
                    { recordHistory: true }
                  );
                }}
                className={`rounded p-1 transition-opacity ${
                  obj.locked
                    ? 'text-amber-500 opacity-100 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                    : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700'
                }`}
              >
                {obj.locked ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                data-testid={`layer-visibility-btn-${obj.id}`}
                title={obj.hidden ? 'Tampilkan layer' : 'Sembunyikan layer'}
                aria-label={obj.hidden ? 'Show layer' : 'Hide layer'}
                onClick={(e) => {
                  e.stopPropagation();
                  setObjectsVisibility([obj.id], !obj.hidden);
                }}
                className={`rounded p-1 transition-opacity ${
                  obj.hidden
                    ? 'text-rose-500 opacity-100 hover:bg-rose-50 dark:hover:bg-rose-500/15'
                    : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700'
                }`}
              >
                {obj.hidden ? (
                  <EyeOff className="h-3 w-3" />
                ) : (
                  <Eye className="h-3 w-3" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  const selectedObjects = selectedIds
    .map((id) => objects[id])
    .filter((o): o is BoardObject => Boolean(o));
  const hasGroupedSelected = selectedObjects.some((o) => Boolean(o.groupId));

  return (
    <div
      data-testid="layers-panel"
      className="flex h-full flex-col gap-2.5"
    >
      {/* Top Stats & Unhide All */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-indigo-500" />
          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            {allObjectsDesc.length} Layer
          </span>
          {hiddenIds.length > 0 && (
            <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
              {hiddenIds.length} tersembunyi
            </span>
          )}
        </div>
        {hiddenIds.length > 0 && canEdit && (
          <button
            type="button"
            data-testid="layers-show-all-btn"
            onClick={() => setObjectsVisibility(hiddenIds, false)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
          >
            <Eye className="h-3 w-3" />
            Tampilkan Semua
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          data-testid="layers-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama atau isi layer..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

      {/* Type Filter Chips */}
      <div className="flex flex-wrap gap-1">
        {LAYER_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            data-testid={`layers-filter-${f.id}`}
            onClick={() => setFilterKind(f.id)}
            className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              filterKind === f.id
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Hint bar */}
      <p className="text-[10px] text-slate-400">
        Seret layer untuk ubah tumpukan • Double-click nama untuk rename
      </p>

      {/* Layer Tree List */}
      <div
        data-testid="layers-list"
        className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5"
      >
        {treeNodes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-700">
            <Layers className="mx-auto mb-2 h-6 w-6 text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {allObjectsDesc.length === 0
                ? 'Kanvas masih kosong'
                : 'Tidak ada layer yang cocok'}
            </p>
          </div>
        ) : (
          treeNodes.map((node) => {
            if (node.kind === 'frame') {
              const key = `frame:${node.frame.id}`;
              const isExpanded = !collapsedNodes[key];
              return (
                <div key={key} className="space-y-0.5">
                  {renderObjectRow(node.frame, 0, {
                    isExpanded,
                    count: node.children.length,
                    onToggle: () => toggleCollapse(key),
                  })}
                  {isExpanded &&
                    node.children.map((ch) => renderObjectRow(ch, 1))}
                </div>
              );
            }

            if (node.kind === 'group') {
              const key = `group:${node.groupId}`;
              const isExpanded = !collapsedNodes[key];
              const memberIds = node.children.map((c) => c.id);
              const allSelected = memberIds.every((id) =>
                selectedIds.includes(id)
              );
              const allHidden = node.children.every((c) => c.hidden);
              return (
                <div key={key} className="space-y-0.5">
                  <div
                    onClick={() => setSelection(memberIds)}
                    className={`group flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs select-none ${
                      allSelected
                        ? 'bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-100'
                        : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapse(key);
                      }}
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                    </button>
                    <Folder className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                      Group ({node.children.length})
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        title={allHidden ? 'Tampilkan grup' : 'Sembunyikan grup'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setObjectsVisibility(memberIds, !allHidden);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700"
                      >
                        {allHidden ? (
                          <EyeOff className="h-3 w-3 text-rose-500" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                  {isExpanded &&
                    node.children.map((ch) => renderObjectRow(ch, 1))}
                </div>
              );
            }

            return renderObjectRow(node.obj, 0);
          })
        )}
      </div>

      {/* Selected Layer Quick Action Bar */}
      {canEdit && selectedIds.length > 0 && (
        <div
          data-testid="layers-selection-actions"
          className="flex items-center justify-between gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800/80"
        >
          <span className="text-[10px] font-semibold text-slate-500">
            {selectedIds.length} dipilih
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="Bring to Front (Paling Atas)"
              onClick={() => reorderLayer(selectedIds, 'front')}
              className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ArrowUpToLine className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Send to Back (Paling Bawah)"
              onClick={() => reorderLayer(selectedIds, 'back')}
              className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
            </button>
            {selectedIds.length >= 2 && (
              <button
                type="button"
                title="Group (Ctrl+G)"
                onClick={() => groupSelection()}
                className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Group className="h-3.5 w-3.5" />
              </button>
            )}
            {hasGroupedSelected && (
              <button
                type="button"
                title="Ungroup (Ctrl+Shift+G)"
                onClick={() => ungroupSelection()}
                className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Ungroup className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="Duplicate (Ctrl+D)"
              onClick={() => duplicateSelection()}
              className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Sembunyikan pilihan"
              onClick={() => setObjectsVisibility(selectedIds, true)}
              className="rounded-md p-1 text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Hapus pilihan"
              onClick={() => deleteObjects(selectedIds)}
              className="rounded-md p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
