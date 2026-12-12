import {
  centerViewportOnPoint,
  clampZoom,
  DEFAULT_CANVAS_SETTINGS,
  DEFAULT_VIEWPORT,
  fitBoundsToViewport,
  getNextZoomStep,
  zoomAtPoint,
  type Bounds,
  type CanvasContextMenuState,
  type CanvasSettings,
  type GridStyle,
  type Point,
  type SaveStatus,
  type Size,
  type ToolType,
  type ViewportState,
} from '@openboard/shared';
import { create } from 'zustand';

const VIEWPORT_STORAGE_PREFIX = 'openboard-studio:viewport:';
const SETTINGS_STORAGE_KEY = 'openboard-studio:canvas-settings:v1';

/** Default world bounds for the starter reference canvas frame centered at (0, 0) */
export const STARTER_WORLD_BOUNDS: Bounds = {
  minX: -480,
  minY: -300,
  maxX: 480,
  maxY: 300,
};

function loadCanvasSettings(): CanvasSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_CANVAS_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_CANVAS_SETTINGS;
    }
    return {
      ...DEFAULT_CANVAS_SETTINGS,
      ...(JSON.parse(raw) as Partial<CanvasSettings>),
    };
  } catch {
    return DEFAULT_CANVAS_SETTINGS;
  }
}

function saveCanvasSettings(settings: CanvasSettings): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

function loadBoardViewport(boardId: string): ViewportState | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${VIEWPORT_STORAGE_PREFIX}${boardId}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<ViewportState>;
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.scale === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return {
        x: parsed.x,
        y: parsed.y,
        scale: clampZoom(parsed.scale),
      };
    }
  } catch {
    // Ignore invalid storage
  }
  return null;
}

function saveBoardViewport(boardId: string, viewport: ViewportState): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    window.localStorage.setItem(
      `${VIEWPORT_STORAGE_PREFIX}${boardId}`,
      JSON.stringify(viewport)
    );
    return true;
  } catch {
    return false;
  }
}

const MAX_HISTORY = 40;

export type ExportDialogScope =
  | 'all'
  | 'selection'
  | 'layers'
  | 'frame'
  | 'frames-pdf';

export interface ExportDialogState {
  isOpen: boolean;
  scope?: ExportDialogScope;
  layerIds?: string[];
  frameId?: string | null;
}

interface CanvasStore {
  boardId: string | null;
  viewport: ViewportState;
  stageSize: Size;
  activeTool: ToolType;
  isSpacePressed: boolean;
  isPanning: boolean;
  cursorWorld: Point;
  settings: CanvasSettings;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  contextMenu: CanvasContextMenuState;
  exportDialog: ExportDialogState;

  // Viewport undo/redo stack (Phase 1); Phase 2 expands this to full object document commands
  historyPast: ViewportState[];
  historyFuture: ViewportState[];

  // Lifecycle
  initializeBoardCanvas: (
    boardId: string,
    stageSize?: Size,
    initialContentBounds?: Bounds
  ) => void;
  setStageSize: (size: Size) => void;

  // Navigation & Viewport
  setViewport: (viewport: ViewportState, options?: { recordHistory?: boolean }) => void;
  panBy: (dx: number, dy: number) => void;
  commitViewportSnapshot: (beforeViewport: ViewportState) => void;
  zoomAtScreenPoint: (
    anchorScreenPoint: Point,
    nextScale: number,
    options?: { recordHistory?: boolean }
  ) => void;
  zoomStep: (direction: 'in' | 'out') => void;
  zoomToPreset: (scale: number) => void;
  resetZoom: () => void;
  fitToContent: (bounds?: Bounds) => void;
  centerOnWorldPoint: (worldPoint: Point, scale?: number) => void;

  // History
  undo: () => void;
  redo: () => void;

  // Interaction & Tool State
  setActiveTool: (tool: ToolType) => void;
  setSpacePressed: (pressed: boolean) => void;
  setIsPanning: (panning: boolean) => void;
  setCursorWorld: (point: Point) => void;

  // Settings
  updateSettings: (patch: Partial<CanvasSettings>) => void;
  cycleGridStyle: () => void;
  toggleSnapToGrid: () => void;
  toggleMinimap: () => void;
  togglePropertiesPanel: () => void;

  // Context Menu
  openContextMenu: (menu: Omit<CanvasContextMenuState, 'isOpen'>) => void;
  closeContextMenu: () => void;

  // Export Studio Dialog
  openExportDialog: (options?: Omit<ExportDialogState, 'isOpen'>) => void;
  closeExportDialog: () => void;

  // Save Status
  setSaveStatus: (status: SaveStatus) => void;
  triggerPersistViewport: () => void;
}

function fitBoundsWithHudInsets(
  bounds: Bounds,
  stageSize: Size,
  showPropertiesPanel: boolean
): ViewportState {
  const leftInset = 76;
  const rightInset = showPropertiesPanel ? 296 : 44;
  const topInset = 44;
  const bottomInset = 92;

  const usableWidth = Math.max(240, stageSize.width - leftInset - rightInset);
  const usableHeight = Math.max(180, stageSize.height - topInset - bottomInset);
  const baseFit = fitBoundsToViewport(
    bounds,
    { width: usableWidth, height: usableHeight },
    32
  );

  return {
    x: baseFit.x + leftInset,
    y: baseFit.y + topInset,
    scale: baseFit.scale,
  };
}

let saveTimer: number | null = null;

export const useCanvasStore = create<CanvasStore>((set, get) => {
  const scheduleViewportSave = () => {
    const { boardId, viewport } = get();
    if (!boardId || typeof window === 'undefined') {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set({ saveStatus: 'offline' });
      return;
    }
    set({ saveStatus: 'saving' });
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
    }
    saveTimer = window.setTimeout(() => {
      const latest = get();
      if (!latest.boardId) {
        return;
      }
      const ok = saveBoardViewport(latest.boardId, latest.viewport);
      set({
        saveStatus: ok ? 'saved' : 'failed',
        lastSavedAt: ok ? new Date().toISOString() : latest.lastSavedAt,
      });
    }, 280);
  };

  const pushHistory = (snapshot: ViewportState) => {
    const past = get().historyPast;
    const last = past[past.length - 1];
    if (
      last &&
      Math.abs(last.x - snapshot.x) < 0.5 &&
      Math.abs(last.y - snapshot.y) < 0.5 &&
      Math.abs(last.scale - snapshot.scale) < 0.001
    ) {
      return;
    }
    set({
      historyPast: [...past.slice(-(MAX_HISTORY - 1)), snapshot],
      historyFuture: [],
    });
  };

  return {
    boardId: null,
    viewport: DEFAULT_VIEWPORT,
    stageSize: { width: 1200, height: 760 },
    activeTool: 'select',
    isSpacePressed: false,
    isPanning: false,
    cursorWorld: { x: 0, y: 0 },
    settings: loadCanvasSettings(),
    saveStatus:
      typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'offline'
        : 'saved',
    lastSavedAt: new Date().toISOString(),
    contextMenu: {
      isOpen: false,
      screenX: 0,
      screenY: 0,
      worldX: 0,
      worldY: 0,
    },
    exportDialog: {
      isOpen: false,
    },
    historyPast: [],
    historyFuture: [],

    initializeBoardCanvas: (boardId, stageSize, initialContentBounds) => {
      const size = stageSize ?? get().stageSize;
      const saved = loadBoardViewport(boardId);
      const viewport =
        saved ??
        fitBoundsWithHudInsets(
          initialContentBounds ?? STARTER_WORLD_BOUNDS,
          size,
          get().settings.showPropertiesPanel
        );

      set({
        boardId,
        viewport,
        stageSize: size,
        activeTool: 'select',
        isSpacePressed: false,
        isPanning: false,
        historyPast: [],
        historyFuture: [],
        contextMenu: { isOpen: false, screenX: 0, screenY: 0, worldX: 0, worldY: 0 },
        saveStatus:
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'saved',
      });
    },

    setStageSize: (nextSize) => {
      const prev = get().stageSize;
      if (
        Math.abs(prev.width - nextSize.width) < 1 &&
        Math.abs(prev.height - nextSize.height) < 1
      ) {
        return;
      }
      // Keep the world center stable when the window resizes
      const vp = get().viewport;
      const dx = (nextSize.width - prev.width) / 2;
      const dy = (nextSize.height - prev.height) / 2;
      set({
        stageSize: nextSize,
        viewport: {
          ...vp,
          x: vp.x + dx,
          y: vp.y + dy,
        },
      });
    },

    setViewport: (nextViewport, options) => {
      const current = get().viewport;
      if (options?.recordHistory) {
        pushHistory(current);
      }
      set({
        viewport: {
          x: nextViewport.x,
          y: nextViewport.y,
          scale: clampZoom(nextViewport.scale),
        },
      });
      scheduleViewportSave();
    },

    panBy: (dx, dy) => {
      const vp = get().viewport;
      set({
        viewport: {
          ...vp,
          x: vp.x + dx,
          y: vp.y + dy,
        },
      });
      scheduleViewportSave();
    },

    commitViewportSnapshot: (beforeViewport) => {
      pushHistory(beforeViewport);
      scheduleViewportSave();
    },

    zoomAtScreenPoint: (anchorScreenPoint, nextScale, options) => {
      const current = get().viewport;
      if (options?.recordHistory) {
        pushHistory(current);
      }
      const next = zoomAtPoint(current, anchorScreenPoint, nextScale);
      set({ viewport: next });
      scheduleViewportSave();
    },

    zoomStep: (direction) => {
      const { viewport, stageSize } = get();
      const nextScale = getNextZoomStep(viewport.scale, direction);
      get().zoomAtScreenPoint(
        { x: stageSize.width / 2, y: stageSize.height / 2 },
        nextScale,
        { recordHistory: true }
      );
    },

    zoomToPreset: (scale) => {
      const { stageSize } = get();
      get().zoomAtScreenPoint(
        { x: stageSize.width / 2, y: stageSize.height / 2 },
        scale,
        { recordHistory: true }
      );
    },

    resetZoom: () => {
      const { stageSize } = get();
      get().setViewport(
        centerViewportOnPoint({ x: 0, y: 0 }, stageSize, 1),
        { recordHistory: true }
      );
    },

    fitToContent: (bounds = STARTER_WORLD_BOUNDS) => {
      const { stageSize, settings } = get();
      const fitted = fitBoundsWithHudInsets(
        bounds,
        stageSize,
        settings.showPropertiesPanel
      );
      get().setViewport(fitted, { recordHistory: true });
    },

    centerOnWorldPoint: (worldPoint, scale) => {
      const { viewport, stageSize } = get();
      const next = centerViewportOnPoint(
        worldPoint,
        stageSize,
        scale ?? viewport.scale
      );
      get().setViewport(next, { recordHistory: true });
    },

    undo: () => {
      const { historyPast, historyFuture, viewport } = get();
      if (historyPast.length === 0) {
        return;
      }
      const previous = historyPast[historyPast.length - 1]!;
      set({
        viewport: previous,
        historyPast: historyPast.slice(0, -1),
        historyFuture: [viewport, ...historyFuture.slice(0, MAX_HISTORY - 1)],
      });
      scheduleViewportSave();
    },

    redo: () => {
      const { historyPast, historyFuture, viewport } = get();
      if (historyFuture.length === 0) {
        return;
      }
      const next = historyFuture[0]!;
      set({
        viewport: next,
        historyPast: [...historyPast, viewport],
        historyFuture: historyFuture.slice(1),
      });
      scheduleViewportSave();
    },

    setActiveTool: (activeTool) => set({ activeTool }),
    setSpacePressed: (isSpacePressed) => set({ isSpacePressed }),
    setIsPanning: (isPanning) => set({ isPanning }),
    setCursorWorld: (cursorWorld) => set({ cursorWorld }),

    updateSettings: (patch) => {
      const nextSettings: CanvasSettings = {
        ...get().settings,
        ...patch,
      };
      const ok = saveCanvasSettings(nextSettings);
      set({
        settings: nextSettings,
        saveStatus: ok ? 'saved' : 'failed',
      });
    },

    cycleGridStyle: () => {
      const order: GridStyle[] = ['dots', 'lines', 'isometric', 'cross', 'none'];
      const current = get().settings.gridStyle;
      const next = order[(order.indexOf(current) + 1) % order.length] ?? 'dots';
      get().updateSettings({ gridStyle: next });
    },

    toggleSnapToGrid: () => {
      get().updateSettings({ snapToGrid: !get().settings.snapToGrid });
    },

    toggleMinimap: () => {
      get().updateSettings({ showMinimap: !get().settings.showMinimap });
    },

    togglePropertiesPanel: () => {
      get().updateSettings({
        showPropertiesPanel: !get().settings.showPropertiesPanel,
      });
    },

    openContextMenu: (menu) =>
      set({
        contextMenu: { ...menu, isOpen: true },
      }),

    closeContextMenu: () =>
      set((state) =>
        state.contextMenu.isOpen
          ? { contextMenu: { ...state.contextMenu, isOpen: false } }
          : state
      ),

    openExportDialog: (options) =>
      set({
        exportDialog: {
          isOpen: true,
          scope: options?.scope,
          layerIds: options?.layerIds,
          frameId: options?.frameId,
        },
      }),

    closeExportDialog: () =>
      set({
        exportDialog: { isOpen: false },
      }),

    setSaveStatus: (saveStatus) => set({ saveStatus }),

    triggerPersistViewport: () => {
      const { boardId, viewport } = get();
      if (!boardId) {
        return;
      }
      const ok = saveBoardViewport(boardId, viewport);
      set({
        saveStatus: ok ? 'saved' : 'failed',
        lastSavedAt: ok ? new Date().toISOString() : get().lastSavedAt,
      });
    },
  };
});
