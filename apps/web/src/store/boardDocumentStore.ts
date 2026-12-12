import {
  findFrameContainedObjectIds,
  getObjectBounds,
  getObjectsBounds,
  isDatasetFormatObject,
  resolveConnectorEndpoints,
  type ArrowheadKind,
  type BoardDocument,
  type BoardObject,
  type BorderLineStyle,
  type ConnectorKind,
  type ConnectorLabelStyle,
  type ConnectorLineStyle,
  type FreehandActiveMode,
  type ObjectShadowPreset,
  type Point,
  type ShapeKind,
  type StickyNoteShape,
  type StickyNoteStyle,
  type StructuredRecord,
  type TemplateId,
  type TextAlign,
  type TextBackgroundStyle,
} from '@openboard/shared';
import { create } from 'zustand';
import {
  createKanbanObject,
  createTableObject,
  createTimelineObject,
} from '../utils/formatFactories';
import {
  buildStarterTemplateObjects,
  createObjectId,
  FRAME_FILL_PALETTE,
  STICKY_PALETTE,
  type FramePresetId,
} from '../utils/templateObjects';
import { apiClient } from '../api/client';
import {
  isYjsSessionActiveFor,
  syncLocalObjectsToYjs,
} from '../realtime/yjsCollaboration';
import { useCanvasStore } from './canvasStore';
import { useCollaborationStore } from './collaborationStore';
import { pendingBoardCreates, useDashboardStore } from './dashboardStore';

const DOC_STORAGE_PREFIX = 'openboard-studio:doc:v1:';
const TOOL_DEFAULTS_STORAGE_KEY = 'openboard-studio:tool-defaults:v1';
const MAX_UNDO_HISTORY = 60;

export type LayerOrderAction = 'front' | 'forward' | 'backward' | 'back';
export type AlignAction = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export interface ActiveTextSelection {
  objectId: string;
  start: number;
  end: number;
}

export interface ToolAuthoringDefaults {
  stickyFill: string;
  stickyTextColor: string;
  stickyStyle: StickyNoteStyle;
  stickyShape: StickyNoteShape;
  stickyFontFamily: string;
  stickyFontSize: number;
  stickyHeaderBadge: string;
  stickyShowAuthor: boolean;
  shapeKind: ShapeKind;
  shapeFill: string;
  shapeStroke: string;
  shapeStrokeWidth: number;
  connectorKind: ConnectorKind;
  connectorStroke: string;
  connectorStrokeWidth: number;
  connectorStartArrow: ArrowheadKind;
  connectorEndArrow: ArrowheadKind;
  connectorLineStyle: ConnectorLineStyle;
  connectorCustomDash?: number[];
  connectorAnimatedFlow: boolean;
  connectorCurveStrength: number;
  connectorHeadScale: number;
  connectorDoubleGap: number;
  connectorLabelStyle: ConnectorLabelStyle;
  connectorCustomStartSvgPath?: string;
  connectorCustomEndSvgPath?: string;
  connectorTemplateName?: string;
  freehandMode: FreehandActiveMode;
  freehandStroke: string;
  freehandWidth: number;
  /** Stabilizer smoothness for freehand drawing (0 = raw, 0.6 = smooth default, 0.82 = ultra-calm) */
  freehandSmoothing: number;
  freehandStrokeStyle: BorderLineStyle;
  freehandTapered: boolean;
  freehandEndArrow: boolean;
  freehandAutoShape: boolean;
  textColor: string;
  textFontFamily: string;
  textFontSize: number;
  textFontWeight: 'normal' | 'bold';
  textFontStyle: 'normal' | 'italic';
  textDecoration: 'none' | 'underline' | 'line-through';
  textAlign: TextAlign;
  textLineHeight: number;
  textLetterSpacing: number;
  textTransform: 'none' | 'uppercase' | 'lowercase';
  textBackgroundColor: string;
  textBackgroundStyle: TextBackgroundStyle;
  textBackgroundSecondaryColor?: string;
  textBackgroundOpacity: number;
  textBackgroundImageSrc?: string;
  textBorderColor?: string;
  textBorderWidth?: number;
  textBorderStyle?: BorderLineStyle;
  textCornerRadius?: number;
  textShadowPreset?: ObjectShadowPreset;
  textShadowColor?: string;
  textShadowBlur?: number;
  textShadowOpacity?: number;
  framePreset: FramePresetId;
  frameFill: string;
  frameStroke: string;
}

export const DEFAULT_TOOL_DEFAULTS: ToolAuthoringDefaults = {
  stickyFill: STICKY_PALETTE[0].fill,
  stickyTextColor: STICKY_PALETTE[0].text,
  stickyStyle: 'classic',
  stickyShape: 'square',
  stickyFontFamily: 'Inter, sans-serif',
  stickyFontSize: 15,
  stickyHeaderBadge: '',
  stickyShowAuthor: false,
  shapeKind: 'rounded-rectangle',
  shapeFill: '#e0e7ff',
  shapeStroke: '#4f46e5',
  shapeStrokeWidth: 2,
  connectorKind: 'curved',
  connectorStroke: '#4f46e5',
  connectorStrokeWidth: 2.25,
  connectorStartArrow: 'none',
  connectorEndArrow: 'filled-arrow',
  connectorLineStyle: 'solid',
  connectorAnimatedFlow: false,
  connectorCurveStrength: 1,
  connectorHeadScale: 1,
  connectorDoubleGap: 6,
  connectorLabelStyle: 'pill',
  freehandMode: 'pen',
  freehandStroke: '#0f172a',
  freehandWidth: 3,
  freehandSmoothing: 0.6,
  freehandStrokeStyle: 'solid',
  freehandTapered: false,
  freehandEndArrow: false,
  freehandAutoShape: false,
  textColor: '#0f172a',
  textFontFamily: 'Inter, sans-serif',
  textFontSize: 20,
  textFontWeight: 'normal',
  textFontStyle: 'normal',
  textDecoration: 'none',
  textAlign: 'left',
  textLineHeight: 1.35,
  textLetterSpacing: 0,
  textTransform: 'none',
  textBackgroundColor: 'transparent',
  textBackgroundStyle: 'solid',
  textBackgroundOpacity: 1,
  framePreset: '16:9',
  frameFill: FRAME_FILL_PALETTE[0].fill,
  frameStroke: FRAME_FILL_PALETTE[0].stroke,
};

function loadStoredToolDefaults(): ToolAuthoringDefaults {
  if (typeof window === 'undefined') {
    return DEFAULT_TOOL_DEFAULTS;
  }
  try {
    const raw = window.localStorage.getItem(TOOL_DEFAULTS_STORAGE_KEY);
    if (!raw) return DEFAULT_TOOL_DEFAULTS;
    return {
      ...DEFAULT_TOOL_DEFAULTS,
      ...(JSON.parse(raw) as Partial<ToolAuthoringDefaults>),
    };
  } catch {
    return DEFAULT_TOOL_DEFAULTS;
  }
}

function saveStoredToolDefaults(defaults: ToolAuthoringDefaults): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOOL_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function cloneObjectsMap(
  objects: Record<string, BoardObject>
): Record<string, BoardObject> {
  const cloned: Record<string, BoardObject> = {};
  for (const [id, obj] of Object.entries(objects)) {
    if (obj.type === 'freehand') {
      cloned[id] = {
        ...obj,
        points: [...obj.points],
        outlinePoints: obj.outlinePoints ? [...obj.outlinePoints] : undefined,
      };
    } else if (obj.type === 'sticky') {
      cloned[id] = {
        ...obj,
        tags: obj.tags ? [...obj.tags] : undefined,
        reactions: obj.reactions ? { ...obj.reactions } : undefined,
      };
    } else if (obj.type === 'connector') {
      cloned[id] = {
        ...obj,
        start: { ...obj.start },
        end: { ...obj.end },
        controlPoint: obj.controlPoint ? { ...obj.controlPoint } : obj.controlPoint,
        customDash: obj.customDash ? [...obj.customDash] : undefined,
      };
    } else if (obj.type === 'image' && obj.crop) {
      cloned[id] = { ...obj, crop: { ...obj.crop } };
    } else if (
      obj.type === 'table' ||
      obj.type === 'kanban' ||
      obj.type === 'timeline'
    ) {
      cloned[id] = {
        ...obj,
        records: obj.records.map((r) => ({ ...r, tags: [...r.tags] })),
      };
    } else if (obj.type === 'matrix') {
      const nextNotes: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(obj.cellNotes)) {
        nextNotes[k] = [...v];
      }
      cloned[id] = {
        ...obj,
        rows: [...obj.rows],
        cols: [...obj.cols],
        quadrantColors: [...obj.quadrantColors],
        cellNotes: nextNotes,
      };
    } else if (obj.type === 'prototype') {
      cloned[id] = {
        ...obj,
        screens: obj.screens.map((s) => ({
          ...s,
          elements: s.elements.map((el) => ({ ...el })),
        })),
      };
    } else if (obj.type === 'engage') {
      cloned[id] = structuredClone(obj);
    } else if (obj.type === 'talktrack') {
      cloned[id] = {
        ...obj,
        chapters: obj.chapters.map((c) => ({
          ...c,
          viewport: { ...c.viewport },
        })),
      };
    } else if (obj.type === 'flow_node') {
      cloned[id] = {
        ...obj,
        lastOutputIds: [...obj.lastOutputIds],
      };
    } else if (obj.type === 'browser') {
      cloned[id] = {
        ...obj,
        tabs: obj.tabs ? obj.tabs.map((t) => ({ ...t })) : undefined,
        history: obj.history ? [...obj.history] : undefined,
        bookmarks: obj.bookmarks ? obj.bookmarks.map((b) => ({ ...b })) : undefined,
      };
    } else if (obj.type === 'video') {
      cloned[id] = {
        ...obj,
        bookmarks: obj.bookmarks ? obj.bookmarks.map((b) => ({ ...b })) : [],
      };
    } else {
      cloned[id] = { ...obj };
    }
  }
  return cloned;
}

function loadStoredDocument(boardId: string): Record<string, BoardObject> | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${DOC_STORAGE_PREFIX}${boardId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BoardDocument>;
    if (parsed && parsed.objects && typeof parsed.objects === 'object') {
      return parsed.objects;
    }
  } catch {
    // Ignore corrupted storage
  }
  return null;
}

function saveStoredDocument(
  boardId: string,
  objects: Record<string, BoardObject>
): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    const payload: BoardDocument = {
      boardId,
      schemaVersion: 1,
      objects,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(
      `${DOC_STORAGE_PREFIX}${boardId}`,
      JSON.stringify(payload)
    );
    return true;
  } catch {
    return false;
  }
}

export function duplicateStoredBoardDocument(
  sourceBoardId: string,
  targetBoardId: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadStoredDocument(sourceBoardId);
    if (existing) {
      saveStoredDocument(targetBoardId, existing);
    }
  } catch {
    // Ignore storage copy failures
  }
}

function expandSelectionWithGroups(
  ids: string[],
  objects: Record<string, BoardObject>
): string[] {
  const result = new Set<string>();
  const groupIds = new Set<string>();

  for (const id of ids) {
    const obj = objects[id];
    if (!obj) continue;
    result.add(id);
    if (obj.groupId) {
      groupIds.add(obj.groupId);
    }
  }

  if (groupIds.size > 0) {
    for (const obj of Object.values(objects)) {
      if (obj.groupId && groupIds.has(obj.groupId)) {
        result.add(obj.id);
      }
    }
  }
  return Array.from(result);
}

function getNextZIndex(objects: Record<string, BoardObject>): number {
  let maxZ = 0;
  for (const obj of Object.values(objects)) {
    if (obj.zIndex > maxZ) {
      maxZ = obj.zIndex;
    }
  }
  return maxZ + 1;
}

export interface BoardDocumentStore {
  boardId: string | null;
  objects: Record<string, BoardObject>;
  selectedIds: string[];
  editingObjectId: string | null;
  activeTextSelection: ActiveTextSelection | null;
  croppingObjectId: string | null;
  clipboard: BoardObject[];
  pasteCount: number;
  toolDefaults: ToolAuthoringDefaults;

  /** Ephemeral live positions during drag so connected arrows follow at 60fps */
  liveDragPositions: Record<string, Point>;

  /** Document Undo/Redo snapshots */
  past: Record<string, BoardObject>[];
  future: Record<string, BoardObject>[];
  isLoadingDocument: boolean;
  hasUnsavedChanges: boolean;

  // Lifecycle
  loadBoardDocument: (boardId: string, templateId: TemplateId) => void;
  persistNow: (options?: { keepalive?: boolean }) => Promise<boolean>;
  applyRemoteObjects: (remoteObjects: Record<string, BoardObject>) => void;
  applyRestoredSnapshot: (restoredObjects: Record<string, BoardObject>) => void;
  updateLiveText: (id: string, text: string) => void;
  importObjects: (
    incoming: Record<string, BoardObject>,
    mode: 'replace' | 'append'
  ) => void;

  // Tool authoring defaults (auto-persisted to localStorage)
  updateToolDefaults: (patch: Partial<ToolAuthoringDefaults>) => void;
  resetToolDefaults: () => void;

  // Selection & Modes
  selectObject: (id: string, additive?: boolean) => void;
  setSelection: (ids: string[]) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setEditingObjectId: (id: string | null) => void;
  setActiveTextSelection: (sel: ActiveTextSelection | null) => void;
  setCroppingObjectId: (id: string | null) => void;
  setLiveDragPositions: (positions: Record<string, Point>) => void;

  // CRUD
  addObject: (obj: BoardObject, options?: { select?: boolean }) => void;
  addObjects: (objs: BoardObject[], options?: { select?: boolean }) => void;
  applyAtomicBatch: (
    additions: BoardObject[],
    patches?: Record<string, Partial<BoardObject>>,
    selectIds?: string[]
  ) => void;
  /** Synchronizes structured records across ALL linked Table / Kanban / Timeline widgets sharing datasetId */
  syncDatasetRecords: (
    datasetId: string,
    nextRecords: StructuredRecord[],
    options?: { recordHistory?: boolean }
  ) => void;
  /** Spawns a linked Table, Kanban, or Timeline sharing the source widget's datasetId */
  spawnLinkedDatasetView: (
    sourceId: string,
    targetKind: 'table' | 'kanban' | 'timeline'
  ) => BoardObject | null;
  updateObject: (
    id: string,
    patch: Partial<BoardObject>,
    options?: { recordHistory?: boolean }
  ) => void;
  updateObjects: (
    patches: Record<string, Partial<BoardObject>>,
    options?: { recordHistory?: boolean }
  ) => void;
  moveObjectsBy: (
    ids: string[],
    dx: number,
    dy: number,
    options?: { recordHistory?: boolean }
  ) => void;
  deleteObjects: (ids: string[]) => void;

  // Grouping, Clipboard, Layering, Alignment, Locking
  groupSelection: () => void;
  ungroupSelection: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  pasteClipboard: (targetCenter?: Point) => BoardObject[];
  duplicateSelection: () => BoardObject[];
  reorderLayer: (ids: string[], action: LayerOrderAction) => void;
  reorderObjectRelative: (
    draggedId: string,
    targetId: string,
    position: 'above' | 'below'
  ) => void;
  setObjectsVisibility: (ids: string[], hidden: boolean) => void;
  alignSelection: (action: AlignAction) => void;
  toggleLockSelection: () => void;

  // History
  pushSnapshot: (snapshot?: Record<string, BoardObject>) => void;
  undo: () => void;
  redo: () => void;
}

let docSaveTimer: number | null = null;
let loadRequestSeq = 0;

export const useBoardDocumentStore = create<BoardDocumentStore>((set, get) => {
  let lastSyncedObjects: Record<string, BoardObject> = {};

  const persistToBackendOrLocal = async (
    options?: { keepalive?: boolean }
  ): Promise<boolean> => {
    const { boardId, objects } = get();
    if (!boardId) return true;

    const localOk = saveStoredDocument(boardId, objects);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useCanvasStore.getState().setSaveStatus('offline');
      return false;
    }

    const backendStatus = useDashboardStore.getState().backendStatus;
    if (backendStatus !== 'connected') {
      set({ hasUnsavedChanges: false });
      useCanvasStore.getState().setSaveStatus(localOk ? 'saved' : 'failed');
      return localOk;
    }

    try {
      const pendingCreate = pendingBoardCreates.get(boardId);
      if (pendingCreate) {
        await pendingCreate;
      }
      const shareToken = useCollaborationStore.getState().shareToken;
      const saved = await apiClient.saveBoardDocument(boardId, objects, {
        ...options,
        shareToken,
      });
      set({ hasUnsavedChanges: false });
      useCanvasStore.getState().setSaveStatus('saved');
      useDashboardStore
        .getState()
        .setBoardObjectCount(saved.boardId, saved.objectCount);
      return true;
    } catch {
      useCanvasStore.getState().setSaveStatus('failed');
      return false;
    }
  };

  const scheduleDocumentSave = () => {
    const { boardId, objects } = get();
    if (!boardId) return;

    // Push real-time diff immediately into the active Yjs CRDT room!
    syncLocalObjectsToYjs(boardId, lastSyncedObjects, objects);
    lastSyncedObjects = objects;

    set({ hasUnsavedChanges: true });
    saveStoredDocument(boardId, objects);
    useDashboardStore
      .getState()
      .setBoardObjectCount(boardId, Object.keys(objects).length);

    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useCanvasStore.getState().setSaveStatus('offline');
      return;
    }

    // When connected to live Yjs WebSocket, server persists Yjs updates directly;
    // still debounce a clean status confirmation & fallback REST save when WS is offline.
    if (isYjsSessionActiveFor(boardId)) {
      useCanvasStore.getState().setSaveStatus('saved');
      set({ hasUnsavedChanges: false });
      return;
    }

    useCanvasStore.getState().setSaveStatus('saving');
    if (docSaveTimer !== null) {
      window.clearTimeout(docSaveTimer);
    }
    docSaveTimer = window.setTimeout(() => {
      docSaveTimer = null;
      void persistToBackendOrLocal();
    }, 320);
  };

  const commitHistory = (before?: Record<string, BoardObject>) => {
    const source = before ?? get().objects;
    const count = Object.keys(source).length;
    // Adaptive Undo stack bound keeps heap memory lean on 2,000+ object boards
    const maxHistory =
      count > 1500 ? 12 : count > 500 ? 25 : MAX_UNDO_HISTORY;
    const snapshot = cloneObjectsMap(source);
    set((state) => ({
      past: [...state.past.slice(-(maxHistory - 1)), snapshot],
      future: [],
    }));
  };

  return {
    boardId: null,
    objects: {},
    selectedIds: [],
    editingObjectId: null,
    activeTextSelection: null,
    croppingObjectId: null,
    clipboard: [],
    pasteCount: 0,
    toolDefaults: loadStoredToolDefaults(),
    liveDragPositions: {},
    past: [],
    future: [],
    isLoadingDocument: false,
    hasUnsavedChanges: false,

    loadBoardDocument: (boardId, templateId) => {
      if (docSaveTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(docSaveTimer);
        docSaveTimer = null;
      }
      const reqId = ++loadRequestSeq;
      const stored = loadStoredDocument(boardId);
      const initialObjects = stored ?? buildStarterTemplateObjects(templateId);
      if (!stored) {
        saveStoredDocument(boardId, initialObjects);
      }

      const backendConnected =
        useDashboardStore.getState().backendStatus === 'connected';

      lastSyncedObjects = initialObjects;
      set({
        boardId,
        objects: initialObjects,
        selectedIds: [],
        editingObjectId: null,
        croppingObjectId: null,
        liveDragPositions: {},
        past: [],
        future: [],
        isLoadingDocument: backendConnected,
        hasUnsavedChanges: false,
      });

      useDashboardStore
        .getState()
        .setBoardObjectCount(boardId, Object.keys(initialObjects).length);

      if (backendConnected) {
        const pendingCreate = pendingBoardCreates.get(boardId);
        const waitAndFetch = async () => {
          if (pendingCreate) {
            await pendingCreate;
          }
          // Skip overwriting if user already started editing while creation finished
          if (reqId !== loadRequestSeq || get().boardId !== boardId || get().hasUnsavedChanges) {
            set({ isLoadingDocument: false });
            return;
          }
          const shareToken = useCollaborationStore.getState().shareToken;
          const { document, access } = await apiClient.getBoard(boardId, shareToken);
          if (reqId !== loadRequestSeq || get().boardId !== boardId || get().hasUnsavedChanges) {
            set({ isLoadingDocument: false });
            return;
          }
          if (access) {
            useCollaborationStore.getState().setSessionAccess({
              boardId,
              shareToken,
              effectiveRole: access.role,
              isGuest: access.isGuest,
            });
          }
          saveStoredDocument(boardId, document.objects);
          lastSyncedObjects = document.objects;
          set({
            objects: document.objects,
            isLoadingDocument: false,
            hasUnsavedChanges: false,
          });
          useDashboardStore
            .getState()
            .setBoardObjectCount(boardId, Object.keys(document.objects).length);
          useCanvasStore.getState().setSaveStatus('saved');
        };

        void waitAndFetch().catch(() => {
          if (reqId !== loadRequestSeq) return;
          set({ isLoadingDocument: false });
        });
      }
    },

    persistNow: async (options) => {
      if (docSaveTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(docSaveTimer);
        docSaveTimer = null;
      }
      return persistToBackendOrLocal(options);
    },

    applyRemoteObjects: (remoteObjects) => {
      const { boardId, selectedIds } = get();
      if (!boardId) return;
      lastSyncedObjects = remoteObjects;
      saveStoredDocument(boardId, remoteObjects);
      set({
        objects: remoteObjects,
        selectedIds: selectedIds.filter((id) => id in remoteObjects),
        isLoadingDocument: false,
      });
      useDashboardStore
        .getState()
        .setBoardObjectCount(boardId, Object.keys(remoteObjects).length);
    },

    applyRestoredSnapshot: (restoredObjects) => {
      const { boardId } = get();
      if (!boardId) return;
      commitHistory();
      const cloned = cloneObjectsMap(restoredObjects);
      lastSyncedObjects = cloned;
      saveStoredDocument(boardId, cloned);
      set({
        objects: cloned,
        selectedIds: [],
        editingObjectId: null,
        croppingObjectId: null,
        hasUnsavedChanges: false,
      });
      useDashboardStore
        .getState()
        .setBoardObjectCount(boardId, Object.keys(cloned).length);
      useCanvasStore.getState().setSaveStatus('saved');
    },

    updateLiveText: (id, text) => {
      const prevObjects = get().objects;
      const existing = prevObjects[id];
      if (!existing) return;
      const now = new Date().toISOString();
      let updated: BoardObject;
      if (existing.type === 'connector') {
        updated = { ...existing, label: text, updatedAt: now };
      } else if (existing.type === 'frame') {
        updated = { ...existing, title: text, updatedAt: now };
      } else if (
        existing.type === 'sticky' ||
        existing.type === 'text' ||
        existing.type === 'shape'
      ) {
        updated = { ...existing, text, updatedAt: now };
      } else {
        return;
      }
      const nextObjects = { ...prevObjects, [id]: updated };
      set({ objects: nextObjects });
      if (get().boardId) {
        syncLocalObjectsToYjs(get().boardId!, lastSyncedObjects, nextObjects);
        lastSyncedObjects = nextObjects;
      }
    },

    importObjects: (incoming, mode) => {
      commitHistory();
      const existing = get().objects;
      let nextObjects: Record<string, BoardObject>;
      let newlySelected: string[];

      if (mode === 'replace') {
        nextObjects = cloneObjectsMap(incoming);
        newlySelected = [];
      } else {
        // Remap colliding IDs on append while preserving internal connector references
        const idMap = new Map<string, string>();
        let nextZ = getNextZIndex(existing);
        const incomingList = Object.values(incoming).sort((a, b) => a.zIndex - b.zIndex);

        for (const obj of incomingList) {
          idMap.set(obj.id, existing[obj.id] ? createObjectId(obj.type) : obj.id);
        }

        nextObjects = { ...existing };
        newlySelected = [];

        for (const obj of incomingList) {
          const mappedId = idMap.get(obj.id)!;
          if (obj.type === 'connector') {
            nextObjects[mappedId] = {
              ...obj,
              id: mappedId,
              zIndex: nextZ++,
              start: {
                ...obj.start,
                objectId: obj.start.objectId
                  ? idMap.get(obj.start.objectId) ?? obj.start.objectId
                  : null,
              },
              end: {
                ...obj.end,
                objectId: obj.end.objectId
                  ? idMap.get(obj.end.objectId) ?? obj.end.objectId
                  : null,
              },
            };
          } else {
            nextObjects[mappedId] = {
              ...obj,
              id: mappedId,
              zIndex: nextZ++,
            };
          }
          newlySelected.push(mappedId);
        }
      }

      set({
        objects: nextObjects,
        selectedIds: newlySelected,
        editingObjectId: null,
        croppingObjectId: null,
      });
      scheduleDocumentSave();
    },

    updateToolDefaults: (patch) =>
      set((state) => {
        const next = { ...state.toolDefaults, ...patch };
        saveStoredToolDefaults(next);
        return { toolDefaults: next };
      }),

    resetToolDefaults: () => {
      saveStoredToolDefaults(DEFAULT_TOOL_DEFAULTS);
      set({ toolDefaults: DEFAULT_TOOL_DEFAULTS });
    },

    selectObject: (id, additive = false) => {
      const { objects, selectedIds } = get();
      if (!objects[id]) return;

      const groupMembers = expandSelectionWithGroups([id], objects);
      if (!additive) {
        set({
          selectedIds: groupMembers,
          croppingObjectId: null,
        });
        return;
      }

      const alreadySelected = groupMembers.every((memberId) =>
        selectedIds.includes(memberId)
      );
      const next = alreadySelected
        ? selectedIds.filter((existing) => !groupMembers.includes(existing))
        : Array.from(new Set([...selectedIds, ...groupMembers]));

      set({ selectedIds: next, croppingObjectId: null });
    },

    setSelection: (ids) => {
      const expanded = expandSelectionWithGroups(ids, get().objects);
      set({ selectedIds: expanded, croppingObjectId: null });
    },

    selectAll: () => {
      const ids = Object.keys(get().objects);
      set({ selectedIds: ids, croppingObjectId: null });
    },

    clearSelection: () =>
      set({
        selectedIds: [],
        editingObjectId: null,
        croppingObjectId: null,
      }),

    setEditingObjectId: (editingObjectId) =>
      set((state) => ({
        editingObjectId,
        activeTextSelection:
          editingObjectId &&
          state.activeTextSelection?.objectId === editingObjectId
            ? state.activeTextSelection
            : null,
      })),
    setActiveTextSelection: (activeTextSelection) =>
      set({ activeTextSelection }),
    setCroppingObjectId: (croppingObjectId) => set({ croppingObjectId }),
    setLiveDragPositions: (liveDragPositions) => set({ liveDragPositions }),

    addObject: (obj, options = { select: true }) => {
      commitHistory();
      const nextZ = getNextZIndex(get().objects);
      const stamped: BoardObject = {
        ...obj,
        zIndex: obj.zIndex > 0 ? Math.max(obj.zIndex, nextZ) : nextZ,
      };
      set((state) => ({
        objects: { ...state.objects, [stamped.id]: stamped },
        selectedIds: options.select === false ? state.selectedIds : [stamped.id],
      }));
      scheduleDocumentSave();
    },

    addObjects: (objs, options = { select: true }) => {
      if (objs.length === 0) return;
      commitHistory();
      let nextZ = getNextZIndex(get().objects);
      const additions: Record<string, BoardObject> = {};
      const addedIds: string[] = [];
      for (const obj of objs) {
        const stamped = { ...obj, zIndex: nextZ++ };
        additions[stamped.id] = stamped;
        addedIds.push(stamped.id);
      }
      set((state) => ({
        objects: { ...state.objects, ...additions },
        selectedIds: options.select === false ? state.selectedIds : addedIds,
      }));
      scheduleDocumentSave();
    },

    applyAtomicBatch: (additions, patches = {}, selectIds) => {
      const patchEntries = Object.entries(patches);
      if (additions.length === 0 && patchEntries.length === 0) return;
      commitHistory();
      const now = new Date().toISOString();
      let nextZ = getNextZIndex(get().objects);
      const nextObjects: Record<string, BoardObject> = { ...get().objects };
      const touchedIds: string[] = [];

      for (const obj of additions) {
        const stamped = { ...obj, zIndex: nextZ++ };
        nextObjects[stamped.id] = stamped;
        touchedIds.push(stamped.id);
      }

      for (const [id, patch] of patchEntries) {
        const existing = nextObjects[id];
        if (!existing) continue;
        nextObjects[id] = {
          ...existing,
          ...patch,
          updatedAt: now,
        } as BoardObject;
        touchedIds.push(id);
      }

      set({
        objects: nextObjects,
        selectedIds: selectIds ?? touchedIds,
        editingObjectId: null,
        croppingObjectId: null,
      });
      scheduleDocumentSave();
    },

    syncDatasetRecords: (
      datasetId,
      nextRecords,
      options = { recordHistory: true }
    ) => {
      const current = get().objects;
      const matchingIds = Object.values(current)
        .filter((o) => isDatasetFormatObject(o) && o.datasetId === datasetId)
        .map((o) => o.id);
      if (matchingIds.length === 0) return;

      if (options.recordHistory !== false) {
        commitHistory();
      }
      const now = new Date().toISOString();
      const copied = nextRecords.map((r) => ({ ...r, tags: [...r.tags] }));
      set((state) => {
        const nextObjects = { ...state.objects };
        for (const id of matchingIds) {
          const existing = nextObjects[id];
          if (existing && isDatasetFormatObject(existing)) {
            nextObjects[id] = {
              ...existing,
              records: copied.map((r) => ({ ...r, tags: [...r.tags] })),
              updatedAt: now,
            };
          }
        }
        return { objects: nextObjects };
      });
      scheduleDocumentSave();
    },

    spawnLinkedDatasetView: (sourceId, targetKind) => {
      const source = get().objects[sourceId];
      if (!source || !isDatasetFormatObject(source)) return null;

      const x = Math.round(source.x + source.width + 56);
      const y = Math.round(source.y);
      const baseRecords = source.records.map((r) => ({ ...r, tags: [...r.tags] }));
      const baseTitle = source.title.replace(/\s*(Table|Kanban|Timeline)\s*$/i, '').trim() || 'Project';

      const created =
        targetKind === 'table'
          ? createTableObject({
              x,
              y,
              title: `${baseTitle} Table`,
              datasetId: source.datasetId,
              records: baseRecords,
            })
          : targetKind === 'kanban'
            ? createKanbanObject({
                x,
                y,
                title: `${baseTitle} Kanban`,
                datasetId: source.datasetId,
                records: baseRecords,
              })
            : createTimelineObject({
                x,
                y,
                title: `${baseTitle} Timeline`,
                datasetId: source.datasetId,
                records: baseRecords,
              });

      get().addObject(created);
      return created;
    },

    updateObject: (id, patch, options = { recordHistory: true }) => {
      const existing = get().objects[id];
      if (!existing) return;
      if (options.recordHistory !== false) {
        commitHistory();
      }
      const updated = {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
      } as BoardObject;
      set((state) => ({
        objects: {
          ...state.objects,
          [id]: updated,
        },
      }));
      scheduleDocumentSave();
    },

    updateObjects: (patches, options = { recordHistory: true }) => {
      const entries = Object.entries(patches);
      if (entries.length === 0) return;
      if (options.recordHistory !== false) {
        commitHistory();
      }
      const now = new Date().toISOString();
      set((state) => {
        const nextObjects = { ...state.objects };
        for (const [id, patch] of entries) {
          const existing = nextObjects[id];
          if (!existing) continue;
          nextObjects[id] = {
            ...existing,
            ...patch,
            updatedAt: now,
          } as BoardObject;
        }
        return { objects: nextObjects };
      });
      scheduleDocumentSave();
    },

    moveObjectsBy: (ids, dx, dy, options = { recordHistory: true }) => {
      if (ids.length === 0 || (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001)) {
        return;
      }
      const currentObjects = get().objects;
      const expandedSet = new Set(expandSelectionWithGroups(ids, currentObjects));
      // Moving any Frame automatically moves all objects contained within it
      for (const id of Array.from(expandedSet)) {
        const obj = currentObjects[id];
        if (obj && obj.type === 'frame' && !obj.locked) {
          for (const childId of findFrameContainedObjectIds(obj, currentObjects)) {
            expandedSet.add(childId);
          }
        }
      }
      const movableIds = Array.from(expandedSet).filter((id) => {
        const obj = currentObjects[id];
        return obj && !obj.locked;
      });
      if (movableIds.length === 0) return;

      if (options.recordHistory !== false) {
        commitHistory();
      }
      const movableSet = new Set(movableIds);
      const now = new Date().toISOString();
      set((state) => {
        const nextObjects = { ...state.objects };
        for (const id of movableIds) {
          const obj = nextObjects[id];
          if (!obj) continue;
          if (obj.type === 'connector') {
            const startMoved =
              !obj.start.objectId || movableSet.has(obj.start.objectId);
            const endMoved =
              !obj.end.objectId || movableSet.has(obj.end.objectId);
            const nextControlPoint = obj.controlPoint
              ? startMoved && endMoved
                ? { x: obj.controlPoint.x + dx, y: obj.controlPoint.y + dy }
                : startMoved || endMoved
                  ? {
                      x: obj.controlPoint.x + dx / 2,
                      y: obj.controlPoint.y + dy / 2,
                    }
                  : obj.controlPoint
              : obj.controlPoint;

            nextObjects[id] = {
              ...obj,
              start: obj.start.objectId
                ? obj.start
                : { ...obj.start, x: obj.start.x + dx, y: obj.start.y + dy },
              end: obj.end.objectId
                ? obj.end
                : { ...obj.end, x: obj.end.x + dx, y: obj.end.y + dy },
              controlPoint: nextControlPoint,
              updatedAt: now,
            };
          } else {
            nextObjects[id] = {
              ...obj,
              x: obj.x + dx,
              y: obj.y + dy,
              updatedAt: now,
            };
          }
        }

        // Also translate manual controlPoint on unselected connectors whose BOTH attached endpoints moved together
        for (const [id, obj] of Object.entries(nextObjects)) {
          if (
            obj.type === 'connector' &&
            !movableSet.has(id) &&
            !obj.locked &&
            obj.controlPoint &&
            obj.start.objectId &&
            obj.end.objectId &&
            movableSet.has(obj.start.objectId) &&
            movableSet.has(obj.end.objectId)
          ) {
            nextObjects[id] = {
              ...obj,
              controlPoint: {
                x: obj.controlPoint.x + dx,
                y: obj.controlPoint.y + dy,
              },
              updatedAt: now,
            };
          }
        }

        return { objects: nextObjects, liveDragPositions: {} };
      });
      scheduleDocumentSave();
    },

    deleteObjects: (ids) => {
      if (ids.length === 0) return;
      const { objects } = get();
      const deleteSet = new Set(
        expandSelectionWithGroups(ids, objects).filter((id) => {
          const obj = objects[id];
          return obj && !obj.locked;
        })
      );
      if (deleteSet.size === 0) return;

      commitHistory();
      const now = new Date().toISOString();
      const nextObjects: Record<string, BoardObject> = {};

      for (const [id, obj] of Object.entries(objects)) {
        if (deleteSet.has(id)) continue;

        // Cleanly detach any remaining connector attached to a deleted object
        if (
          obj.type === 'connector' &&
          ((obj.start.objectId && deleteSet.has(obj.start.objectId)) ||
            (obj.end.objectId && deleteSet.has(obj.end.objectId)))
        ) {
          const resolved = resolveConnectorEndpoints(obj, objects);
          nextObjects[id] = {
            ...obj,
            start:
              obj.start.objectId && deleteSet.has(obj.start.objectId)
                ? { objectId: null, anchor: 'auto', x: resolved.start.x, y: resolved.start.y }
                : obj.start,
            end:
              obj.end.objectId && deleteSet.has(obj.end.objectId)
                ? { objectId: null, anchor: 'auto', x: resolved.end.x, y: resolved.end.y }
                : obj.end,
            updatedAt: now,
          };
        } else {
          nextObjects[id] = obj;
        }
      }

      set((state) => ({
        objects: nextObjects,
        selectedIds: state.selectedIds.filter((id) => !deleteSet.has(id)),
        editingObjectId:
          state.editingObjectId && deleteSet.has(state.editingObjectId)
            ? null
            : state.editingObjectId,
        croppingObjectId:
          state.croppingObjectId && deleteSet.has(state.croppingObjectId)
            ? null
            : state.croppingObjectId,
      }));
      scheduleDocumentSave();
    },

    groupSelection: () => {
      const { selectedIds, objects } = get();
      const validIds = selectedIds.filter((id) => Boolean(objects[id]));
      if (validIds.length < 2) return;

      commitHistory();
      const groupId = createObjectId('grp');
      const now = new Date().toISOString();
      set((state) => {
        const nextObjects = { ...state.objects };
        for (const id of validIds) {
          const obj = nextObjects[id];
          if (obj) {
            nextObjects[id] = { ...obj, groupId, updatedAt: now };
          }
        }
        return { objects: nextObjects };
      });
      scheduleDocumentSave();
    },

    ungroupSelection: () => {
      const { selectedIds, objects } = get();
      const groupedIds = selectedIds.filter((id) => Boolean(objects[id]?.groupId));
      if (groupedIds.length === 0) return;

      commitHistory();
      const now = new Date().toISOString();
      set((state) => {
        const nextObjects = { ...state.objects };
        for (const id of groupedIds) {
          const obj = nextObjects[id];
          if (obj) {
            nextObjects[id] = { ...obj, groupId: null, updatedAt: now };
          }
        }
        return { objects: nextObjects };
      });
      scheduleDocumentSave();
    },

    copySelection: () => {
      const { selectedIds, objects } = get();
      const items = selectedIds
        .map((id) => objects[id])
        .filter((obj): obj is BoardObject => Boolean(obj));
      if (items.length === 0) return;

      const clonedMap = cloneObjectsMap(
        Object.fromEntries(items.map((item) => [item.id, item]))
      );
      set({
        clipboard: Object.values(clonedMap),
        pasteCount: 0,
      });
    },

    cutSelection: () => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return;
      get().copySelection();
      get().deleteObjects(selectedIds);
    },

    pasteClipboard: (targetCenter) => {
      const { clipboard, objects, pasteCount } = get();
      if (clipboard.length === 0) return [];

      commitHistory();
      const now = new Date().toISOString();
      const nextPasteCount = pasteCount + 1;

      const sourceBounds = getObjectsBounds(clipboard, objects);
      let offsetX = 28 * nextPasteCount;
      let offsetY = 28 * nextPasteCount;
      if (targetCenter && sourceBounds) {
        const srcCenterX = (sourceBounds.minX + sourceBounds.maxX) / 2;
        const srcCenterY = (sourceBounds.minY + sourceBounds.maxY) / 2;
        offsetX = targetCenter.x - srcCenterX;
        offsetY = targetCenter.y - srcCenterY;
      }

      const idMap = new Map<string, string>();
      const groupMap = new Map<string, string>();
      for (const item of clipboard) {
        idMap.set(item.id, createObjectId(item.type));
        if (item.groupId && !groupMap.has(item.groupId)) {
          groupMap.set(item.groupId, createObjectId('grp'));
        }
      }

      let nextZ = getNextZIndex(objects);
      const created: BoardObject[] = [];
      const additions: Record<string, BoardObject> = {};

      for (const item of clipboard) {
        const newId = idMap.get(item.id)!;
        const newGroupId = item.groupId ? groupMap.get(item.groupId) ?? null : null;

        let copy: BoardObject;
        if (item.type === 'connector') {
          const resolved = resolveConnectorEndpoints(item, objects);
          const mappedStartId = item.start.objectId
            ? idMap.get(item.start.objectId) ?? null
            : null;
          const mappedEndId = item.end.objectId
            ? idMap.get(item.end.objectId) ?? null
            : null;
          copy = {
            ...item,
            id: newId,
            groupId: newGroupId,
            zIndex: nextZ++,
            locked: false,
            start: mappedStartId
              ? { ...item.start, objectId: mappedStartId }
              : {
                  objectId: null,
                  anchor: 'auto',
                  x: resolved.start.x + offsetX,
                  y: resolved.start.y + offsetY,
                },
            end: mappedEndId
              ? { ...item.end, objectId: mappedEndId }
              : {
                  objectId: null,
                  anchor: 'auto',
                  x: resolved.end.x + offsetX,
                  y: resolved.end.y + offsetY,
                },
            createdAt: now,
            updatedAt: now,
          };
        } else if (item.type === 'freehand') {
          copy = {
            ...item,
            id: newId,
            groupId: newGroupId,
            x: item.x + offsetX,
            y: item.y + offsetY,
            points: [...item.points],
            zIndex: nextZ++,
            locked: false,
            createdAt: now,
            updatedAt: now,
          };
        } else {
          copy = {
            ...item,
            id: newId,
            groupId: newGroupId,
            x: item.x + offsetX,
            y: item.y + offsetY,
            zIndex: nextZ++,
            locked: false,
            createdAt: now,
            updatedAt: now,
          };
        }

        created.push(copy);
        additions[copy.id] = copy;
      }

      set((state) => ({
        objects: { ...state.objects, ...additions },
        selectedIds: created.map((c) => c.id),
        pasteCount: nextPasteCount,
      }));
      scheduleDocumentSave();
      return created;
    },

    duplicateSelection: () => {
      const { selectedIds } = get();
      if (selectedIds.length === 0) return [];
      get().copySelection();
      return get().pasteClipboard();
    },

    reorderLayer: (ids, action) => {
      if (ids.length === 0) return;
      const { objects } = get();
      const sorted = Object.values(objects).sort((a, b) => a.zIndex - b.zIndex);
      const idSet = new Set(ids);
      const selected = sorted.filter((o) => idSet.has(o.id));
      const others = sorted.filter((o) => !idSet.has(o.id));

      if (selected.length === 0) return;

      let reordered: BoardObject[];
      if (action === 'front') {
        reordered = [...others, ...selected];
      } else if (action === 'back') {
        reordered = [...selected, ...others];
      } else if (action === 'forward') {
        reordered = [...sorted];
        for (let i = reordered.length - 2; i >= 0; i -= 1) {
          const cur = reordered[i]!;
          const next = reordered[i + 1]!;
          if (idSet.has(cur.id) && !idSet.has(next.id)) {
            reordered[i] = next;
            reordered[i + 1] = cur;
          }
        }
      } else {
        reordered = [...sorted];
        for (let i = 1; i < reordered.length; i += 1) {
          const cur = reordered[i]!;
          const prev = reordered[i - 1]!;
          if (idSet.has(cur.id) && !idSet.has(prev.id)) {
            reordered[i] = prev;
            reordered[i - 1] = cur;
          }
        }
      }

      commitHistory();
      const now = new Date().toISOString();
      const nextObjects: Record<string, BoardObject> = {};
      reordered.forEach((obj, idx) => {
        nextObjects[obj.id] = {
          ...obj,
          zIndex: idx + 1,
          updatedAt: idSet.has(obj.id) ? now : obj.updatedAt,
        };
      });

      set({ objects: nextObjects });
      scheduleDocumentSave();
    },

    reorderObjectRelative: (draggedId, targetId, position) => {
      if (draggedId === targetId) return;
      const { objects } = get();
      const dragged = objects[draggedId];
      const target = objects[targetId];
      if (!dragged || !target) return;

      // Ascending by zIndex: index 0 is bottom-most, last index is top-most (front)
      const sorted = Object.values(objects).sort((a, b) => a.zIndex - b.zIndex);
      const withoutDragged = sorted.filter((o) => o.id !== draggedId);
      const targetIdx = withoutDragged.findIndex((o) => o.id === targetId);
      if (targetIdx === -1) return;

      // 'above' in Figma Layers Panel = higher zIndex (after target in ascending array)
      const insertIdx = position === 'above' ? targetIdx + 1 : targetIdx;
      const reordered = [...withoutDragged];
      reordered.splice(insertIdx, 0, dragged);

      commitHistory();
      const now = new Date().toISOString();
      const nextObjects: Record<string, BoardObject> = {};
      reordered.forEach((obj, idx) => {
        nextObjects[obj.id] = {
          ...obj,
          zIndex: idx + 1,
          updatedAt: obj.id === draggedId ? now : obj.updatedAt,
        };
      });

      set({ objects: nextObjects });
      scheduleDocumentSave();
    },

    setObjectsVisibility: (ids, hidden) => {
      if (ids.length === 0) return;
      const { objects, selectedIds } = get();
      const patches: Record<string, Partial<BoardObject>> = {};
      for (const id of ids) {
        if (objects[id]) {
          patches[id] = { hidden: hidden || undefined };
        }
      }
      if (Object.keys(patches).length === 0) return;
      get().updateObjects(patches, { recordHistory: true });
      if (hidden) {
        const hideSet = new Set(ids);
        const remaining = selectedIds.filter((id) => !hideSet.has(id));
        if (remaining.length !== selectedIds.length) {
          set({ selectedIds: remaining });
        }
      }
    },

    alignSelection: (action) => {
      const { selectedIds, objects } = get();
      const items = selectedIds
        .map((id) => objects[id])
        .filter(
          (obj): obj is BoardObject =>
            Boolean(obj) && obj!.type !== 'connector' && !obj!.locked
        );
      if (items.length < 2) return;

      const totalBounds = getObjectsBounds(items, objects);
      if (!totalBounds) return;

      const centerX = (totalBounds.minX + totalBounds.maxX) / 2;
      const centerY = (totalBounds.minY + totalBounds.maxY) / 2;

      const patches: Record<string, Partial<BoardObject>> = {};
      for (const obj of items) {
        const b = getObjectBounds(obj, objects);
        let dx = 0;
        let dy = 0;
        if (action === 'left') dx = totalBounds.minX - b.minX;
        if (action === 'right') dx = totalBounds.maxX - b.maxX;
        if (action === 'centerX') dx = centerX - (b.minX + b.maxX) / 2;
        if (action === 'top') dy = totalBounds.minY - b.minY;
        if (action === 'bottom') dy = totalBounds.maxY - b.maxY;
        if (action === 'centerY') dy = centerY - (b.minY + b.maxY) / 2;

        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
          patches[obj.id] = { x: obj.x + dx, y: obj.y + dy };
        }
      }

      get().updateObjects(patches, { recordHistory: true });
    },

    toggleLockSelection: () => {
      const { selectedIds, objects } = get();
      const items = selectedIds
        .map((id) => objects[id])
        .filter((obj): obj is BoardObject => Boolean(obj));
      if (items.length === 0) return;

      const shouldLock = items.some((obj) => !obj.locked);
      const patches: Record<string, Partial<BoardObject>> = {};
      for (const item of items) {
        patches[item.id] = { locked: shouldLock };
      }
      get().updateObjects(patches, { recordHistory: true });
    },

    pushSnapshot: (snapshot) => {
      commitHistory(snapshot);
    },

    undo: () => {
      const { past, future, objects } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1]!;
      set({
        objects: cloneObjectsMap(previous),
        past: past.slice(0, -1),
        future: [cloneObjectsMap(objects), ...future.slice(0, MAX_UNDO_HISTORY - 1)],
        selectedIds: [],
        editingObjectId: null,
        croppingObjectId: null,
        liveDragPositions: {},
      });
      scheduleDocumentSave();
    },

    redo: () => {
      const { past, future, objects } = get();
      if (future.length === 0) return;
      const next = future[0]!;
      set({
        objects: cloneObjectsMap(next),
        past: [...past, cloneObjectsMap(objects)],
        future: future.slice(1),
        selectedIds: [],
        editingObjectId: null,
        croppingObjectId: null,
        liveDragPositions: {},
      });
      scheduleDocumentSave();
    },
  };
});
