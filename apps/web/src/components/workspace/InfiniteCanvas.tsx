import {
  boundsIntersect,
  clampZoom,
  cullObjectsToBounds,
  findFrameContainedObjectIds,
  findNearestAnchor,
  getObjectAnchors,
  getObjectBounds,
  getObjectsBounds,
  getVisibleWorldBounds,
  hasMinBoardRole,
  hitTestFreehandStroke,
  isInteractiveFormatObject,
  pointInBounds,
  screenToWorld,
  snapPoint,
  type AnchorSide,
  type BoardMetadata,
  type BoardObject,
  type BorderLineStyle,
  type Bounds,
  type ConnectorObject,
  type FrameObject,
  type FreehandObject,
  type FreehandToolMode,
  type ImageObject,
  type InteractiveFormatObject,
  type Point,
  type ViewportState,
} from '@openboard/shared';
import type Konva from 'konva';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Arrow,
  Circle,
  Ellipse,
  Layer,
  Line,
  Rect,
  RegularPolygon,
  Stage,
  Transformer,
} from 'react-konva';
import { broadcastLocalCursor } from '../../realtime/yjsCollaboration';
import { useAuthStore } from '../../store/authStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { STARTER_WORLD_BOUNDS, useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import {
  createImageObjectFromUrl,
  extractDroppedWebImagePayload,
  hasDroppableImageTypes,
  readImageFileAsObject,
} from '../../utils/imageUpload';
import { createVideoObject } from '../../utils/formatFactories';
import { isLocalVideoFile, uploadLocalVideoFile } from '../../utils/videoUpload';
import { computeDraftShapeGeometry } from '../../utils/shapeDraft';
import {
  buildVariableStrokeOutline,
  recognizeSmartInkShape,
  snapRulerEndpoint,
} from '../../utils/smartInk';
import { isAnimatedImageUrl } from '../../utils/stickerCatalog';
import {
  finalizeSmoothStroke,
  StrokeStabilizer,
} from '../../utils/strokeSmoothing';
import { resolveBorderDash } from '../../utils/surfaceStyle';
import {
  estimateTextBoxAutoSize,
  estimateTextBoxHeight,
  getTextBoxPadding,
  hasTextBoxVisualBackground,
} from '../../utils/textLayout';
import {
  createConnectorObject,
  createFrameObject,
  createObjectId,
  createShapeObject,
  createStickyNote,
  createTextObject,
  FRAME_PRESETS,
} from '../../utils/templateObjects';
import { AnimatedMediaOverlay } from './canvas/AnimatedMediaOverlay';
import { BoardObjectNode } from './canvas/BoardObjectNode';
import { CanvasBackgroundLayer } from './canvas/CanvasBackgroundLayer';
import { CollaboratorCursorsLayer } from './canvas/CollaboratorCursorsLayer';
import { BACKGROUND_PRESETS } from '../../utils/backgroundProcessor';
import { ConnectorNode, DraftConnectorPreview } from './canvas/ConnectorNode';
import { ImageCropOverlay } from './canvas/ImageCropOverlay';
import { InlineTextEditor } from './canvas/InlineTextEditor';
import { InteractiveFormatsOverlay } from './formats/InteractiveFormatsOverlay';
import { GridLayer } from './GridLayer';

interface InfiniteCanvasProps {
  board: BoardMetadata;
  onRequestImageUpload: (atWorldPoint?: Point) => void;
  onRequestCommentAt?: (worldPoint: Point, targetObjectId: string | null) => void;
  overlays?: React.ReactNode;
}

const SURFACE_BG: Record<
  'light' | 'dark',
  Record<'default' | 'warm' | 'blueprint', string>
> = {
  light: {
    default: '#f8fafc',
    warm: '#faf8f4',
    blueprint: '#f0f7fb',
  },
  dark: {
    default: '#0b1120',
    warm: '#141210',
    blueprint: '#091826',
  },
};

function isConnectableObject(obj: BoardObject): boolean {
  return (
    obj.type === 'sticky' ||
    obj.type === 'shape' ||
    obj.type === 'text' ||
    obj.type === 'image' ||
    isInteractiveFormatObject(obj)
  );
}

function isEmptyGhostTextBox(obj: BoardObject | undefined): boolean {
  if (!obj || obj.type !== 'text') return false;
  if (obj.text.trim().length > 0) return false;
  const hasBgImage =
    obj.backgroundStyle === 'image' && Boolean(obj.backgroundImageSrc);
  const hasBgColor =
    Boolean(obj.backgroundColor) && obj.backgroundColor !== 'transparent';
  return !hasBgImage && !hasBgColor;
}

export const InfiniteCanvas: React.FC<InfiniteCanvasProps> = ({
  board,
  onRequestImageUpload,
  onRequestCommentAt,
  overlays,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());

  // Canvas viewport & UI settings
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const activeTool = useCanvasStore((s) => s.activeTool);
  const isSpacePressed = useCanvasStore((s) => s.isSpacePressed);
  const isPanning = useCanvasStore((s) => s.isPanning);
  const cursorWorld = useCanvasStore((s) => s.cursorWorld);
  const settings = useCanvasStore((s) => s.settings);

  const initializeBoardCanvas = useCanvasStore((s) => s.initializeBoardCanvas);
  const setStageSize = useCanvasStore((s) => s.setStageSize);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const panBy = useCanvasStore((s) => s.panBy);
  const commitViewportSnapshot = useCanvasStore((s) => s.commitViewportSnapshot);
  const zoomAtScreenPoint = useCanvasStore((s) => s.zoomAtScreenPoint);
  const setIsPanning = useCanvasStore((s) => s.setIsPanning);
  const setCursorWorld = useCanvasStore((s) => s.setCursorWorld);
  const openContextMenu = useCanvasStore((s) => s.openContextMenu);
  const closeContextMenu = useCanvasStore((s) => s.closeContextMenu);

  // Document store
  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const editingObjectId = useBoardDocumentStore((s) => s.editingObjectId);
  const croppingObjectId = useBoardDocumentStore((s) => s.croppingObjectId);
  const toolDefaults = useBoardDocumentStore((s) => s.toolDefaults);
  const liveDragPositions = useBoardDocumentStore((s) => s.liveDragPositions);

  const loadBoardDocument = useBoardDocumentStore((s) => s.loadBoardDocument);
  const selectObject = useBoardDocumentStore((s) => s.selectObject);
  const setSelection = useBoardDocumentStore((s) => s.setSelection);
  const clearSelection = useBoardDocumentStore((s) => s.clearSelection);
  const setEditingObjectId = useBoardDocumentStore((s) => s.setEditingObjectId);
  const setCroppingObjectId = useBoardDocumentStore((s) => s.setCroppingObjectId);
  const setLiveDragPositions = useBoardDocumentStore((s) => s.setLiveDragPositions);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const updateObjects = useBoardDocumentStore((s) => s.updateObjects);
  const moveObjectsBy = useBoardDocumentStore((s) => s.moveObjectsBy);
  const deleteObjects = useBoardDocumentStore((s) => s.deleteObjects);
  const updateLiveText = useBoardDocumentStore((s) => s.updateLiveText);

  const effectiveRole = useCollaborationStore((s) => s.effectiveRole);
  const peers = useCollaborationStore((s) => s.peers);
  const canEdit = hasMinBoardRole(effectiveRole, 'EDITOR');
  const canComment = hasMinBoardRole(effectiveRole, 'COMMENTER');

  const theme = useThemeStore((s) => s.theme);
  const pushToast = useToastStore((s) => s.pushToast);
  const isDark = theme === 'dark';

  // Local ephemeral authoring states
  const [marquee, setMarquee] = useState<{ start: Point; current: Point } | null>(null);
  const [draftShape, setDraftShape] = useState<{
    start: Point;
    current: Point;
    shiftKey: boolean;
  } | null>(null);
  const [draftFrame, setDraftFrame] = useState<{ start: Point; current: Point } | null>(null);
  const [draftConnector, setDraftConnector] = useState<{
    startObjectId: string | null;
    startAnchor: AnchorSide;
    startPoint: Point;
    currentPoint: Point;
    hoverTargetId: string | null;
    hoverTargetAnchor: AnchorSide;
  } | null>(null);
  const [draftStrokeMeta, setDraftStrokeMeta] = useState<{
    origin: Point;
    mode: FreehandToolMode | 'laser';
    stroke: string;
    strokeWidth: number;
    strokeStyle?: BorderLineStyle;
  } | null>(null);
  const [laserTrails, setLaserTrails] = useState<
    Array<{ id: string; points: number[]; color: string; createdAt: number }>
  >([]);
  const [laserNow, setLaserNow] = useState<number>(() => Date.now());
  const [liveTransforms, setLiveTransforms] = useState<
    Record<
      string,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation: number;
        fontSize?: number;
      }
    >
  >({});
  const [hoveredObjId, setHoveredObjId] = useState<string | null>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);
  const [liveConnectorDrag, setLiveConnectorDrag] = useState<{
    dx: number;
    dy: number;
    connectorIds: string[];
    movedNodeIds: string[];
  } | null>(null);

  // Refs for zero-rerender 60-120fps drawing & live resize
  const activeStrokeRef = useRef<{
    stabilizer: StrokeStabilizer;
    mode: FreehandToolMode | 'laser';
    stroke: string;
    strokeWidth: number;
    smoothing: number;
    strokeStyle: BorderLineStyle;
    tapered: boolean;
    endArrow: boolean;
    autoShape: boolean;
    straightEnd: Point | null;
  } | null>(null);
  const draftLineRef = useRef<Konva.Line | null>(null);
  const draftTipRef = useRef<Konva.Circle | null>(null);
  const liveTransformsRef = useRef<
    Record<
      string,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation: number;
        fontSize?: number;
      }
    >
  >({});
  const transformSessionRef = useRef<
    Record<string, { width: number; height: number; fontSize?: number }>
  >({});

  // Refs for low-overhead gestures
  const panStateRef = useRef<{
    active: boolean;
    lastScreen: Point;
    startViewport: ViewportState;
    moved: boolean;
  }>({
    active: false,
    lastScreen: { x: 0, y: 0 },
    startViewport: viewport,
    moved: false,
  });

  const multiDragRef = useRef<{
    active: boolean;
    leadId: string | null;
    startLead: Point;
    peerStarts: Record<string, Point>;
    connectorIds: string[];
    transformerNodeIds: Set<string>;
  }>({
    active: false,
    leadId: null,
    startLead: { x: 0, y: 0 },
    peerStarts: {},
    connectorIds: [],
    transformerNodeIds: new Set(),
  });

  const eraserActiveRef = useRef<{ active: boolean; hitIds: Set<string> }>({
    active: false,
    hitIds: new Set(),
  });

  const pendingCursorRef = useRef<Point | null>(null);
  const cursorRafRef = useRef<number | null>(null);

  const registerNodeRef = useCallback((id: string, node: Konva.Node | null) => {
    if (node) {
      nodeRefs.current.set(id, node);
    } else {
      nodeRefs.current.delete(id);
    }
  }, []);

  // Load board document and initialize viewport on mount / board change
  useEffect(() => {
    loadBoardDocument(board.id, board.templateId);

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const initialSize = {
      width: Math.max(320, Math.round(rect.width)),
      height: Math.max(240, Math.round(rect.height)),
    };

    // Fit to real loaded objects if present, else starter origin bounds
    const loadedObjs = Object.values(useBoardDocumentStore.getState().objects);
    const contentBounds =
      getObjectsBounds(loadedObjs, useBoardDocumentStore.getState().objects) ??
      STARTER_WORLD_BOUNDS;
    initializeBoardCanvas(board.id, initialSize, contentBounds);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setStageSize({
        width: Math.max(320, Math.round(entry.contentRect.width)),
        height: Math.max(240, Math.round(entry.contentRect.height)),
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (cursorRafRef.current !== null) {
        window.cancelAnimationFrame(cursorRafRef.current);
      }
    };
  }, [board.id, board.templateId, initializeBoardCanvas, loadBoardDocument, setStageSize]);

  // Attach Konva Transformer to selected resizable nodes (only in Select mode!)
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;

    if (
      editingObjectId ||
      croppingObjectId ||
      !canEdit ||
      activeTool !== 'select'
    ) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }

    const nodes: Konva.Node[] = [];
    for (const id of selectedIds) {
      const obj = objects[id];
      if (
        !obj ||
        obj.type === 'connector' ||
        obj.locked ||
        isInteractiveFormatObject(obj)
      ) {
        continue;
      }
      const node = nodeRefs.current.get(id);
      if (node) {
        nodes.push(node);
      }
    }
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, objects, editingObjectId, croppingObjectId, canEdit, activeTool]);

  // Fade out active Laser Pointer comet trails smoothly without adding permanent board objects
  useEffect(() => {
    if (laserTrails.length === 0) return;
    let rafId = 0;
    const tick = () => {
      const now = Date.now();
      setLaserNow(now);
      setLaserTrails((prev) => prev.filter((t) => now - t.createdAt < 1350));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [laserTrails.length]);

  const commitActiveFreehand = useCallback(() => {
    const active = activeStrokeRef.current;
    if (!active) return;
    activeStrokeRef.current = null;
    setDraftStrokeMeta(null);

    const origin = active.stabilizer.getOrigin();

    // Ephemeral Laser Pointer mode: leaves a glowing fading comet trail, zero saved objects!
    if (active.mode === 'laser') {
      const rawPts = active.stabilizer.flush();
      if (rawPts.length >= 4) {
        const worldPts: number[] = [];
        for (let i = 0; i < rawPts.length - 1; i += 2) {
          worldPts.push(origin.x + (rawPts[i] ?? 0), origin.y + (rawPts[i + 1] ?? 0));
        }
        setLaserTrails((prev) => [
          ...prev.slice(-6),
          {
            id: createObjectId('laser'),
            points: worldPts,
            color: active.stroke === '#0f172a' ? '#ef4444' : active.stroke,
            createdAt: Date.now(),
          },
        ]);
      }
      return;
    }

    const rawPoints = active.straightEnd
      ? [
          0,
          0,
          Math.round((active.straightEnd.x - origin.x) * 10) / 10,
          Math.round((active.straightEnd.y - origin.y) * 10) / 10,
        ]
      : active.stabilizer.flush();

    const finalized = finalizeSmoothStroke(rawPoints, origin, {
      smoothing: active.straightEnd ? 0 : active.smoothing,
      strokeWidth: active.strokeWidth,
    });

    // Optional Smart Ink Auto-Shape recognition (Circle, Ellipse, Rect, Diamond, Triangle, Line, Arrow)
    if (
      active.autoShape &&
      !active.straightEnd &&
      active.mode !== 'highlighter'
    ) {
      const recognized = recognizeSmartInkShape(
        finalized.points,
        { x: finalized.x, y: finalized.y },
        { preferArrow: active.endArrow }
      );
      if (recognized) {
        const isLineLike =
          recognized.shapeKind === 'line' || recognized.shapeKind === 'arrow';
        const smartShape = createShapeObject({
          shapeKind: recognized.shapeKind,
          x: recognized.x,
          y: recognized.y,
          width: recognized.width,
          height: recognized.height,
          rotation: recognized.rotation,
          fill: isLineLike ? 'transparent' : 'transparent',
          stroke: active.stroke,
          strokeWidth: Math.max(2, active.strokeWidth),
        });
        addObject(smartShape, { select: false });
        pushToast({
          title: `Auto-Shape: ${recognized.shapeKind.replace('-', ' ')}`,
          variant: 'info',
        });
        return;
      }
    }

    const isVariableBrush =
      active.mode === 'calligraphy' || (active.tapered && active.mode === 'pen');
    const outlinePoints = isVariableBrush
      ? buildVariableStrokeOutline(
          finalized.points,
          active.strokeWidth,
          active.mode === 'calligraphy' ? 'calligraphy' : 'tapered'
        )
      : undefined;

    const now = new Date().toISOString();
    const strokeObj: FreehandObject = {
      id: createObjectId('draw'),
      type: 'freehand',
      mode: active.mode,
      x: finalized.x,
      y: finalized.y,
      width: finalized.width,
      height: finalized.height,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      groupId: null,
      frameId: null,
      points: finalized.points,
      outlinePoints,
      stroke: active.stroke,
      strokeWidth: active.strokeWidth,
      strokeStyle:
        active.mode === 'dashed'
          ? active.strokeStyle === 'solid'
            ? 'dashed'
            : active.strokeStyle
          : active.strokeStyle !== 'solid'
            ? active.strokeStyle
            : undefined,
      tapered: active.tapered || undefined,
      endArrow: active.endArrow || undefined,
      glowColor: active.mode === 'neon' ? active.stroke : undefined,
      createdAt: now,
      updatedAt: now,
    };
    addObject(strokeObj, { select: false });
  }, [addObject, pushToast]);

  // Global window mouseup guard for panning / erasing / drawing
  useEffect(() => {
    const handleWindowUp = () => {
      if (panStateRef.current.active) {
        const { startViewport, moved } = panStateRef.current;
        panStateRef.current.active = false;
        setIsPanning(false);
        if (moved) {
          commitViewportSnapshot(startViewport);
        }
      }
      if (activeStrokeRef.current) {
        commitActiveFreehand();
      }
      if (eraserActiveRef.current.active) {
        const hitIds = Array.from(eraserActiveRef.current.hitIds);
        eraserActiveRef.current.active = false;
        eraserActiveRef.current.hitIds.clear();
        if (hitIds.length > 0) {
          deleteObjects(hitIds);
        }
      }
    };
    window.addEventListener('mouseup', handleWindowUp);
    window.addEventListener('blur', handleWindowUp);
    return () => {
      window.removeEventListener('mouseup', handleWindowUp);
      window.removeEventListener('blur', handleWindowUp);
    };
  }, [commitActiveFreehand, commitViewportSnapshot, deleteObjects, setIsPanning]);

  // Clipboard image paste handler
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          e.preventDefault();
          const vp = useCanvasStore.getState().viewport;
          const sz = useCanvasStore.getState().stageSize;
          const center = screenToWorld({ x: sz.width / 2, y: sz.height / 2 }, vp);
          try {
            const imgObj = await readImageFileAsObject(file, center, board.id);
            addObject(imgObj);
            setActiveTool('select');
            pushToast({ title: 'Pasted image from clipboard', variant: 'success' });
          } catch {
            pushToast({ title: 'Could not paste image', variant: 'error' });
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addObject, board.id, pushToast, setActiveTool]);

  // Merge ephemeral live drag positions so connectors, formats & GIFs follow dragged objects live at 60fps
  const liveObjectsMap = useMemo(() => {
    const dragKeys = Object.keys(liveDragPositions);
    if (dragKeys.length === 0 && !liveConnectorDrag) {
      return objects;
    }
    const merged: Record<string, BoardObject> = { ...objects };
    for (const id of dragKeys) {
      const base = merged[id];
      const pos = liveDragPositions[id];
      if (base && pos) {
        merged[id] = { ...base, x: pos.x, y: pos.y };
      }
    }
    if (liveConnectorDrag) {
      const { dx, dy, connectorIds, movedNodeIds } = liveConnectorDrag;
      const movedSet = new Set<string>([...movedNodeIds, ...connectorIds]);
      for (const connId of connectorIds) {
        const base = merged[connId];
        if (!base || base.type !== 'connector') continue;
        const startMoved = !base.start.objectId || movedSet.has(base.start.objectId);
        const endMoved = !base.end.objectId || movedSet.has(base.end.objectId);
        const nextControl = base.controlPoint
          ? startMoved && endMoved
            ? { x: base.controlPoint.x + dx, y: base.controlPoint.y + dy }
            : startMoved || endMoved
              ? { x: base.controlPoint.x + dx / 2, y: base.controlPoint.y + dy / 2 }
              : base.controlPoint
          : base.controlPoint;
        merged[connId] = {
          ...base,
          start: base.start.objectId
            ? base.start
            : { ...base.start, x: base.start.x + dx, y: base.start.y + dy },
          end: base.end.objectId
            ? base.end
            : { ...base.end, x: base.end.x + dx, y: base.end.y + dy },
          controlPoint: nextControl,
        };
      }
      // Also shift manual controlPoint live on unselected connectors whose both attached objects are moving
      const movedNodeSet = new Set<string>(movedNodeIds);
      const selectedConnSet = new Set<string>(connectorIds);
      for (const [id, base] of Object.entries(merged)) {
        if (
          base.type === 'connector' &&
          !selectedConnSet.has(id) &&
          !base.locked &&
          base.controlPoint &&
          base.start.objectId &&
          base.end.objectId &&
          movedNodeSet.has(base.start.objectId) &&
          movedNodeSet.has(base.end.objectId)
        ) {
          merged[id] = {
            ...base,
            controlPoint: {
              x: base.controlPoint.x + dx,
              y: base.controlPoint.y + dy,
            },
          };
        }
      }
    }
    return merged;
  }, [objects, liveDragPositions, liveConnectorDrag]);

  const sortedObjects = useMemo(
    () =>
      Object.values(objects)
        .filter((o) => !o.hidden)
        .sort((a, b) => a.zIndex - b.zIndex),
    [objects]
  );

  const nonConnectorObjects = useMemo(
    () => sortedObjects.filter((o) => o.type !== 'connector'),
    [sortedObjects]
  );

  const frameObjects = useMemo(
    () => sortedObjects.filter((o): o is FrameObject => o.type === 'frame'),
    [sortedObjects]
  );

  const contentObjects = useMemo(
    () => sortedObjects.filter((o) => o.type !== 'connector' && o.type !== 'frame'),
    [sortedObjects]
  );

  const connectorObjects = useMemo(
    () =>
      sortedObjects.filter(
        (o): o is ConnectorObject => o.type === 'connector'
      ),
    [sortedObjects]
  );

  // Spatial Viewport Culling: render only objects inside padded visible world bounds (+ pinned active IDs)
  const paddedVisibleBounds = useMemo(() => {
    const raw = getVisibleWorldBounds(viewport, stageSize);
    const pad = Math.max(220, 260 / Math.max(0.2, viewport.scale));
    return {
      minX: raw.minX - pad,
      minY: raw.minY - pad,
      maxX: raw.maxX + pad,
      maxY: raw.maxY + pad,
    };
  }, [viewport, stageSize]);

  const pinnedObjectIds = useMemo(() => {
    const set = new Set<string>(selectedIds);
    if (editingObjectId) set.add(editingObjectId);
    if (croppingObjectId) set.add(croppingObjectId);
    for (const id of Object.keys(liveDragPositions)) {
      set.add(id);
    }
    for (const obj of contentObjects) {
      if ((obj.type === 'browser' || obj.type === 'desktop_app') && obj.dockSide) {
        set.add(obj.id);
      }
    }
    return set;
  }, [selectedIds, editingObjectId, croppingObjectId, liveDragPositions, contentObjects]);

  const visibleFrameObjects = useMemo(
    () =>
      cullObjectsToBounds(
        frameObjects,
        paddedVisibleBounds,
        liveObjectsMap,
        pinnedObjectIds
      ),
    [frameObjects, paddedVisibleBounds, liveObjectsMap, pinnedObjectIds]
  );

  const visibleContentObjects = useMemo(
    () =>
      cullObjectsToBounds(
        contentObjects,
        paddedVisibleBounds,
        liveObjectsMap,
        pinnedObjectIds
      ),
    [contentObjects, paddedVisibleBounds, liveObjectsMap, pinnedObjectIds]
  );

  const visibleFormatObjects = useMemo(
    () =>
      visibleContentObjects
        .filter((obj): obj is InteractiveFormatObject =>
          isInteractiveFormatObject(obj)
        )
        .map(
          (obj) =>
            (liveObjectsMap[obj.id] as InteractiveFormatObject | undefined) ?? obj
        ),
    [visibleContentObjects, liveObjectsMap]
  );

  const visibleAnimatedImages = useMemo(
    () =>
      visibleContentObjects
        .filter(
          (obj): obj is ImageObject =>
            obj.type === 'image' &&
            (Boolean(obj.isAnimated) ||
              obj.stickerKind === 'gif' ||
              isAnimatedImageUrl(obj.src))
        )
        .map((obj) => (liveObjectsMap[obj.id] as ImageObject | undefined) ?? obj),
    [visibleContentObjects, liveObjectsMap]
  );

  const visibleConnectorObjects = useMemo(
    () =>
      cullObjectsToBounds(
        connectorObjects,
        paddedVisibleBounds,
        liveObjectsMap,
        pinnedObjectIds
      ),
    [connectorObjects, paddedVisibleBounds, liveObjectsMap, pinnedObjectIds]
  );

  const renderedObjectCount =
    visibleFrameObjects.length +
    visibleContentObjects.length +
    visibleConnectorObjects.length;

  const lowDetailMode = viewport.scale < 0.35 || renderedObjectCount > 250;

  const handleStartEditObj = useCallback(
    (id: string) => {
      if (!canEdit) return;
      const target = useBoardDocumentStore.getState().objects[id];
      if (target?.type === 'image') {
        setCroppingObjectId(id);
        return;
      }
      setEditingObjectId(id);
    },
    [canEdit, setCroppingObjectId, setEditingObjectId]
  );

  const noopTransformEnd = useCallback(() => {}, []);

  const findConnectableAtPoint = useCallback(
    (worldPt: Point, excludeId?: string | null): {
      object: BoardObject;
      anchor: Exclude<AnchorSide, 'auto' | 'center'>;
      point: Point;
    } | null => {
      const margin = 18 / Math.max(0.4, viewport.scale);
      for (let i = nonConnectorObjects.length - 1; i >= 0; i -= 1) {
        const obj = nonConnectorObjects[i];
        if (!obj || obj.id === excludeId || !isConnectableObject(obj)) continue;
        const b = getObjectBounds(obj);
        if (
          worldPt.x >= b.minX - margin &&
          worldPt.x <= b.maxX + margin &&
          worldPt.y >= b.minY - margin &&
          worldPt.y <= b.maxY + margin
        ) {
          const nearest = findNearestAnchor(obj, worldPt);
          return { object: obj, anchor: nearest.anchor, point: nearest.point };
        }
      }
      return null;
    },
    [nonConnectorObjects, viewport.scale]
  );

  const getPointerWorld = useCallback(
    (fallbackClient?: Point): Point => {
      const stage = stageRef.current;
      const pointer = stage?.getPointerPosition();
      if (pointer) {
        return screenToWorld(pointer, useCanvasStore.getState().viewport);
      }
      if (fallbackClient && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        return screenToWorld(
          { x: fallbackClient.x - rect.left, y: fallbackClient.y - rect.top },
          useCanvasStore.getState().viewport
        );
      }
      return { x: 0, y: 0 };
    },
    []
  );

  // --- Object Event Handlers (Single-Leader Multi-Drag safe with Konva.Transformer._proxyDrag) ---
  const handleDragStartObj = useCallback((id: string) => {
    // Konva's Transformer._proxyDrag triggers secondary dragstart on every attached peer node.
    // Keep strictly one lead node per drag gesture so startLead & peerStarts are NEVER overwritten!
    if (multiDragRef.current.active) {
      return;
    }

    const state = useBoardDocumentStore.getState();
    const baseIds = state.selectedIds.includes(id) ? state.selectedIds : [id];
    const lead = state.objects[id];
    if (!lead || lead.locked) return;

    // Expand dragged set with group peers and any objects contained inside dragged Frames
    const dragIdSet = new Set<string>(baseIds);
    for (const candidateId of Array.from(dragIdSet)) {
      const obj = state.objects[candidateId];
      if (!obj) continue;
      if (obj.groupId) {
        for (const other of Object.values(state.objects)) {
          if (other.groupId === obj.groupId) {
            dragIdSet.add(other.id);
          }
        }
      }
      if (obj.type === 'frame' && !obj.locked) {
        for (const childId of findFrameContainedObjectIds(obj, state.objects)) {
          dragIdSet.add(childId);
        }
      }
    }

    const peerStarts: Record<string, Point> = {};
    const connectorIds: string[] = [];
    for (const peerId of dragIdSet) {
      const peer = state.objects[peerId];
      if (!peer || peer.locked) continue;
      if (peer.type === 'connector') {
        connectorIds.push(peerId);
      } else {
        peerStarts[peerId] = { x: peer.x, y: peer.y };
      }
    }

    const transformerNodeIds = new Set<string>(
      (transformerRef.current?.nodes() ?? []).map((n) => n.id())
    );

    multiDragRef.current = {
      active: true,
      leadId: id,
      startLead: { x: lead.x, y: lead.y },
      peerStarts,
      connectorIds,
      transformerNodeIds,
    };
  }, []);

  const handleDragMoveObj = useCallback(
    (id: string, rawX: number, rawY: number) => {
      // Ignore secondary dragmove events fired by Konva.Transformer._proxyDrag on peer nodes
      if (!multiDragRef.current.active || multiDragRef.current.leadId !== id) {
        return;
      }

      const { snapToGrid, gridSize } = useCanvasStore.getState().settings;
      const snapped = snapToGrid
        ? snapPoint({ x: rawX, y: rawY }, gridSize)
        : { x: rawX, y: rawY };
      const leadNode = nodeRefs.current.get(id);
      if (leadNode && snapToGrid) {
        leadNode.x(snapped.x);
        leadNode.y(snapped.y);
      }

      const { startLead, peerStarts, connectorIds, transformerNodeIds } =
        multiDragRef.current;
      const dx = snapped.x - startLead.x;
      const dy = snapped.y - startLead.y;

      const livePositions: Record<string, Point> = {};
      for (const [peerId, startPos] of Object.entries(peerStarts)) {
        const nextPos = { x: startPos.x + dx, y: startPos.y + dy };
        livePositions[peerId] = nextPos;
        if (peerId !== id) {
          const peerNode = nodeRefs.current.get(peerId);
          // Avoid shifting a Transformer peer BEFORE Konva._proxyDrag adds frame-1 dx & starts its drag,
          // which would otherwise double-apply frame-1 dx on that peer.
          const isManagedByTransformer = transformerNodeIds.has(peerId);
          if (peerNode && (!isManagedByTransformer || peerNode.isDragging())) {
            peerNode.x(nextPos.x);
            peerNode.y(nextPos.y);
          }
        }
      }
      setLiveDragPositions(livePositions);
      setLiveConnectorDrag({
        dx,
        dy,
        connectorIds,
        movedNodeIds: Object.keys(peerStarts),
      });
    },
    [setLiveDragPositions]
  );

  const handleDragEndObj = useCallback(
    (id: string, rawX: number, rawY: number) => {
      // If a secondary peer fires dragend AFTER leadId already committed the atomic move,
      // simply snap its Konva node back to the exact committed store position and exit!
      if (!multiDragRef.current.active) {
        const committed = useBoardDocumentStore.getState().objects[id];
        const peerNode = nodeRefs.current.get(id);
        if (committed && committed.type !== 'connector' && peerNode) {
          peerNode.x(committed.x);
          peerNode.y(committed.y);
        }
        return;
      }

      // If a secondary peer fires dragend BEFORE leadId finishes, wait for leadId to commit atomically
      if (multiDragRef.current.leadId !== id) {
        return;
      }

      const { snapToGrid, gridSize } = useCanvasStore.getState().settings;
      const snapped = snapToGrid
        ? snapPoint({ x: rawX, y: rawY }, gridSize)
        : { x: rawX, y: rawY };
      const { startLead, peerStarts, connectorIds } = multiDragRef.current;
      const dx = snapped.x - startLead.x;
      const dy = snapped.y - startLead.y;

      const peerIds = Object.keys(peerStarts);
      const allMoveIds = [...peerIds, ...connectorIds];
      const moved = Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5;

      // Clear active flag FIRST so any synchronous stopDrag() dragend on peers is cleanly ignored
      multiDragRef.current = {
        active: false,
        leadId: null,
        startLead: { x: 0, y: 0 },
        peerStarts: {},
        connectorIds: [],
        transformerNodeIds: new Set(),
      };
      setLiveDragPositions({});
      setLiveConnectorDrag(null);

      // Commit atomic store move FIRST so committed positions are immediately authoritative
      if (moved) {
        moveObjectsBy(allMoveIds.length > 0 ? allMoveIds : [id], dx, dy, {
          recordHistory: true,
        });
      }

      // Sync every dragged Konva node directly to exact final coordinates (zero residual Transformer drift)
      for (const [peerId, startPos] of Object.entries(peerStarts)) {
        const peerNode = nodeRefs.current.get(peerId);
        if (!peerNode) continue;
        if (peerNode.isDragging()) {
          peerNode.stopDrag();
        }
        peerNode.x(moved ? startPos.x + dx : startPos.x);
        peerNode.y(moved ? startPos.y + dy : startPos.y);
      }

      window.requestAnimationFrame(() => {
        transformerRef.current?.forceUpdate();
        transformerRef.current?.getLayer()?.batchDraw();
      });
    },
    [moveObjectsBy, setLiveDragPositions]
  );

  // Live zero-stretch resize for Text, Sticky, Shape & Frame nodes during Transformer drag
  const handleTransformerStart = useCallback(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const currentObjects = useBoardDocumentStore.getState().objects;
    const session: Record<string, { width: number; height: number; fontSize?: number }> = {};
    for (const node of tr.nodes()) {
      const obj = currentObjects[node.id()];
      if (!obj || obj.type === 'connector') continue;
      session[obj.id] = {
        width: obj.width,
        height: obj.height,
        fontSize: obj.type === 'text' ? obj.fontSize : undefined,
      };
    }
    transformSessionRef.current = session;
    liveTransformsRef.current = {};
  }, []);

  const handleTransformerTransform = useCallback(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const nodes = tr.nodes();
    if (nodes.length !== 1) return;

    const activeAnchor = tr.getActiveAnchor() ?? '';
    if (!activeAnchor || activeAnchor === 'rotater') return;

    const node = nodes[0]!;
    const id = node.id();
    const obj = useBoardDocumentStore.getState().objects[id];
    if (
      !obj ||
      (obj.type !== 'text' &&
        obj.type !== 'sticky' &&
        obj.type !== 'shape' &&
        obj.type !== 'frame')
    ) {
      return;
    }

    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    if (Math.abs(scaleX - 1) < 1e-4 && Math.abs(scaleY - 1) < 1e-4) {
      return;
    }

    const isLine =
      obj.type === 'shape' &&
      (obj.shapeKind === 'line' || obj.shapeKind === 'arrow');
    const prev = liveTransformsRef.current[id];
    const baseW = prev?.width ?? obj.width;
    const baseH = prev?.height ?? obj.height;

    let nextW = Math.max(32, baseW * Math.abs(scaleX));
    let nextH = Math.max(isLine ? 4 : 24, baseH * Math.abs(scaleY));
    let nextFontSize: number | undefined = prev?.fontSize ?? (obj.type === 'text' ? obj.fontSize : undefined);

    if (obj.type === 'text') {
      const isCorner =
        activeAnchor === 'top-left' ||
        activeAnchor === 'top-right' ||
        activeAnchor === 'bottom-left' ||
        activeAnchor === 'bottom-right';
      const start = transformSessionRef.current[id];
      const textPad = getTextBoxPadding({
        hasVisualBg: hasTextBoxVisualBackground(obj),
        backgroundStyle: obj.backgroundStyle,
        borderWidth: obj.borderWidth,
      });
      if (isCorner && obj.lockAspectRatio && start && start.fontSize) {
        const uniformRatio = nextW / Math.max(1, start.width);
        nextFontSize = Math.max(
          8,
          Math.min(200, Math.round(start.fontSize * uniformRatio))
        );
        nextH = estimateTextBoxHeight({
          text: obj.text,
          width: nextW,
          fontSize: nextFontSize,
          fontFamily: obj.fontFamily,
          fontWeight: obj.fontWeight,
          fontStyle: obj.fontStyle,
          lineHeight: obj.lineHeight,
          letterSpacing: obj.letterSpacing,
          textTransform: obj.textTransform,
          padding: textPad,
        });
      } else {
        const minFitH = estimateTextBoxHeight({
          text: obj.text,
          width: nextW,
          fontSize: nextFontSize ?? obj.fontSize,
          fontFamily: obj.fontFamily,
          fontWeight: obj.fontWeight,
          fontStyle: obj.fontStyle,
          lineHeight: obj.lineHeight,
          letterSpacing: obj.letterSpacing,
          textTransform: obj.textTransform,
          padding: textPad,
        });
        if (activeAnchor === 'middle-left' || activeAnchor === 'middle-right') {
          nextH = minFitH;
        }
      }
    }

    // Reset Konva node scale immediately so text & strokes NEVER stretch visually
    node.scaleX(1);
    node.scaleY(1);
    node.width(nextW);
    node.height(nextH);

    liveTransformsRef.current[id] = {
      x: node.x(),
      y: node.y(),
      width: nextW,
      height: nextH,
      rotation: node.rotation(),
      ...(nextFontSize !== undefined ? { fontSize: nextFontSize } : {}),
    };
    setLiveTransforms({ ...liveTransformsRef.current });
  }, []);

  // Atomic commit for Konva Transformer (handles single & multi-node resize/rotate)
  const handleTransformerEnd = useCallback(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const nodes = tr.nodes();
    const liveMap = liveTransformsRef.current;
    liveTransformsRef.current = {};
    transformSessionRef.current = {};
    setLiveTransforms({});
    if (nodes.length === 0) return;

    const currentObjects = useBoardDocumentStore.getState().objects;
    const patches: Record<string, Partial<BoardObject>> = {};

    for (const node of nodes) {
      const id = node.id();
      const obj = currentObjects[id];
      if (!obj || obj.type === 'connector') continue;

      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      const rotation = Math.round(node.rotation() * 10) / 10;
      const x = Math.round(node.x());
      const y = Math.round(node.y());

      node.scaleX(1);
      node.scaleY(1);

      if (obj.type === 'freehand') {
        const scaledPoints: number[] = [];
        for (let i = 0; i < obj.points.length - 1; i += 2) {
          scaledPoints.push(
            Math.round((obj.points[i] ?? 0) * scaleX * 10) / 10,
            Math.round((obj.points[i + 1] ?? 0) * scaleY * 10) / 10
          );
        }
        const scaledOutline = obj.outlinePoints
          ? obj.outlinePoints.map((val, idx) =>
              Math.round(val * (idx % 2 === 0 ? scaleX : scaleY) * 10) / 10
            )
          : undefined;
        patches[id] = {
          x,
          y,
          width: Math.max(12, Math.round(obj.width * Math.abs(scaleX))),
          height: Math.max(12, Math.round(obj.height * Math.abs(scaleY))),
          rotation,
          points: scaledPoints,
          outlinePoints: scaledOutline,
        } as Partial<FreehandObject>;
      } else {
        const live = liveMap[id];
        const baseW = live ? live.width : obj.width;
        const baseH = live ? live.height : obj.height;
        const isLine =
          obj.type === 'shape' &&
          (obj.shapeKind === 'line' || obj.shapeKind === 'arrow');
        const keepAspect = obj.lockAspectRatio ?? obj.type === 'image';
        let nextW = Math.max(24, Math.round(baseW * Math.abs(scaleX)));
        let nextH = Math.max(
          isLine ? 4 : 24,
          Math.round(baseH * Math.abs(scaleY))
        );
        if (keepAspect && baseW > 0 && baseH > 0 && !isLine && !live) {
          const ratio = baseW / baseH;
          const uniformScale = Math.max(Math.abs(scaleX), Math.abs(scaleY));
          nextW = Math.max(24, Math.round(baseW * uniformScale));
          nextH = Math.max(24, Math.round(nextW / ratio));
        }
        const patch: Partial<BoardObject> = {
          x,
          y,
          width: nextW,
          height: nextH,
          rotation,
        };
        if (obj.type === 'text') {
          const textPatch = patch as Partial<BoardObject> & {
            fontSize?: number;
            autoWidth?: boolean;
          };
          if (live?.fontSize !== undefined) {
            textPatch.fontSize = live.fontSize;
          } else if (Math.abs(nextW - obj.width) >= 2) {
            // User explicitly dragged width handles: lock wrapping width until Auto-fit
            textPatch.autoWidth = false;
          }
        }
        patches[id] = patch;
      }
    }

    updateObjects(patches, { recordHistory: true });
  }, [updateObjects]);

  const handleContextMenuObj = useCallback(
    (_id: string, evt: PointerEvent) => {
      const containerRect = containerRef.current?.getBoundingClientRect();
      const localX = containerRect ? evt.clientX - containerRect.left : evt.clientX;
      const localY = containerRect ? evt.clientY - containerRect.top : evt.clientY;
      const world = screenToWorld({ x: localX, y: localY }, useCanvasStore.getState().viewport);
      openContextMenu({
        screenX: evt.clientX,
        screenY: evt.clientY,
        worldX: world.x,
        worldY: world.y,
      });
    },
    [openContextMenu]
  );

  const handleConnectorEndpointDragEnd = useCallback(
    (connectorId: string, endKey: 'start' | 'end', worldPt: Point) => {
      const conn = useBoardDocumentStore.getState().objects[connectorId];
      if (!conn || conn.type !== 'connector') return;
      const otherObjId =
        endKey === 'start' ? conn.end.objectId : conn.start.objectId;
      const snappedTarget = findConnectableAtPoint(worldPt, otherObjId);

      const nextEndpoint = snappedTarget
        ? {
            objectId: snappedTarget.object.id,
            anchor: snappedTarget.anchor,
            x: snappedTarget.point.x,
            y: snappedTarget.point.y,
          }
        : {
            objectId: null,
            anchor: 'auto' as AnchorSide,
            x: Math.round(worldPt.x),
            y: Math.round(worldPt.y),
          };

      updateObject(
        connectorId,
        endKey === 'start' ? { start: nextEndpoint } : { end: nextEndpoint },
        { recordHistory: true }
      );
    },
    [findConnectableAtPoint, updateObject]
  );

  const handleConnectorControlPointDragEnd = useCallback(
    (connectorId: string, controlPoint: Point | null) => {
      updateObject(connectorId, { controlPoint }, { recordHistory: true });
    },
    [updateObject]
  );

  // --- Stage Input Handlers ---
  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    closeContextMenu();

    const stage = stageRef.current;
    const pointer = stage?.getPointerPosition() ?? {
      x: stageSize.width / 2,
      y: stageSize.height / 2,
    };

    const modeMultiplier =
      e.evt.deltaMode === 1 ? 16 : e.evt.deltaMode === 2 ? 400 : 1;
    const dx = e.evt.deltaX * modeMultiplier;
    const dy = e.evt.deltaY * modeMultiplier;

    const isPinchOrModifierZoom = e.evt.ctrlKey || e.evt.metaKey;
    const isDiscreteMouseWheel =
      Math.abs(dx) < 0.5 && Math.abs(dy) >= 40 && Number.isInteger(e.evt.deltaY);

    const shouldZoom =
      isPinchOrModifierZoom ||
      settings.wheelMode === 'zoom' ||
      (settings.wheelMode === 'auto' && isDiscreteMouseWheel);

    if (shouldZoom) {
      const sensitivity = isPinchOrModifierZoom ? 0.0085 : 0.0018;
      const clampedDelta = Math.max(-240, Math.min(240, dy));
      const factor = Math.exp(-clampedDelta * sensitivity);
      zoomAtScreenPoint(pointer, clampZoom(viewport.scale * factor));
    } else {
      panBy(-dx, -dy);
    }
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    closeContextMenu();

    const button = e.evt.button;
    const shouldPan =
      button === 1 || (button === 0 && (activeTool === 'hand' || isSpacePressed));

    if (shouldPan) {
      e.evt.preventDefault();
      panStateRef.current = {
        active: true,
        lastScreen: { x: e.evt.clientX, y: e.evt.clientY },
        startViewport: { ...useCanvasStore.getState().viewport },
        moved: false,
      };
      setIsPanning(true);
      return;
    }

    if (button !== 0) return;

    const worldPt = getPointerWorld({ x: e.evt.clientX, y: e.evt.clientY });
    const snapped = settings.snapToGrid
      ? snapPoint(worldPt, settings.gridSize)
      : worldPt;

    // Clicking anywhere while editing commits cleanly & prunes empty ghost Text Boxes
    if (editingObjectId) {
      const activeEl = document.activeElement;
      if (
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLInputElement
      ) {
        activeEl.blur();
      }
      const latestEditing =
        useBoardDocumentStore.getState().objects[editingObjectId];
      if (isEmptyGhostTextBox(latestEditing)) {
        deleteObjects([editingObjectId]);
      }
      setEditingObjectId(null);
    }

    if (activeTool === 'select') {
      // Only start marquee when clicking directly on empty stage background
      if (e.target === stageRef.current) {
        // Also prune any legacy empty ghost Text Boxes when deselecting them
        const currentState = useBoardDocumentStore.getState();
        const ghostIds = currentState.selectedIds.filter((id) =>
          isEmptyGhostTextBox(currentState.objects[id])
        );
        if (ghostIds.length > 0) {
          deleteObjects(ghostIds);
        }
        clearSelection();
        if (canEdit) {
          setMarquee({ start: worldPt, current: worldPt });
        }
      }
      return;
    }

    if (activeTool === 'comment') {
      if (canComment) {
        let hitObjId: string | null = null;
        for (let i = contentObjects.length - 1; i >= 0; i -= 1) {
          const obj = contentObjects[i];
          if (obj && pointInBounds(worldPt, getObjectBounds(obj))) {
            hitObjId = obj.id;
            break;
          }
        }
        onRequestCommentAt?.(worldPt, hitObjId);
      }
      return;
    }

    if (!canEdit) {
      return;
    }

    if (activeTool === 'frame') {
      setDraftFrame({ start: snapped, current: snapped });
      return;
    }

    if (activeTool === 'sticky') {
      e.evt.preventDefault();
      const author = useAuthStore.getState().user?.displayName || 'You';
      const sticky = createStickyNote({
        x: Math.round(snapped.x - 100),
        y: Math.round(snapped.y - 90),
        fill: toolDefaults.stickyFill,
        textColor: toolDefaults.stickyTextColor,
        stickyStyle: toolDefaults.stickyStyle ?? 'classic',
        stickyShape: toolDefaults.stickyShape ?? 'square',
        fontFamily: toolDefaults.stickyFontFamily,
        fontSize: toolDefaults.stickyFontSize ?? 15,
        headerBadge: toolDefaults.stickyHeaderBadge || undefined,
        showAuthor: toolDefaults.stickyShowAuthor || undefined,
        authorName: toolDefaults.stickyShowAuthor ? author : undefined,
        text: '',
      });
      addObject(sticky);
      setActiveTool('select');
      window.requestAnimationFrame(() => setEditingObjectId(sticky.id));
      return;
    }

    if (activeTool === 'text') {
      e.evt.preventDefault();
      const initialBgColor = toolDefaults.textBackgroundColor;
      const initialBgStyle = toolDefaults.textBackgroundStyle;
      const initialBgImg = toolDefaults.textBackgroundImageSrc;
      const initialPad = getTextBoxPadding({
        hasVisualBg: hasTextBoxVisualBackground({
          backgroundColor: initialBgColor,
          backgroundStyle: initialBgStyle,
          backgroundImageSrc: initialBgImg,
        }),
        backgroundStyle: initialBgStyle,
        borderWidth: toolDefaults.textBorderWidth,
      });
      const initialSize = estimateTextBoxAutoSize({
        text: '',
        currentWidth: 84,
        autoWidth: true,
        fontSize: toolDefaults.textFontSize,
        fontFamily: toolDefaults.textFontFamily,
        fontWeight: toolDefaults.textFontWeight,
        fontStyle: toolDefaults.textFontStyle,
        lineHeight: toolDefaults.textLineHeight,
        letterSpacing: toolDefaults.textLetterSpacing,
        textTransform: toolDefaults.textTransform,
        padding: initialPad,
      });
      const textObj = createTextObject({
        x: Math.round(snapped.x),
        y: Math.round(snapped.y - Math.round(initialSize.height / 2)),
        width: initialSize.width,
        height: initialSize.height,
        autoWidth: true,
        fontFamily: toolDefaults.textFontFamily,
        fontSize: toolDefaults.textFontSize,
        fontWeight: toolDefaults.textFontWeight,
        fontStyle: toolDefaults.textFontStyle,
        textDecoration: toolDefaults.textDecoration,
        textAlign: toolDefaults.textAlign,
        lineHeight: toolDefaults.textLineHeight,
        letterSpacing: toolDefaults.textLetterSpacing,
        textTransform: toolDefaults.textTransform,
        textColor: toolDefaults.textColor,
        backgroundColor: toolDefaults.textBackgroundColor,
        backgroundStyle: toolDefaults.textBackgroundStyle,
        backgroundSecondaryColor: toolDefaults.textBackgroundSecondaryColor,
        backgroundOpacity: toolDefaults.textBackgroundOpacity,
        backgroundImageSrc: toolDefaults.textBackgroundImageSrc,
        borderColor: toolDefaults.textBorderColor,
        borderWidth: toolDefaults.textBorderWidth,
        borderStyle: toolDefaults.textBorderStyle,
        cornerRadius: toolDefaults.textCornerRadius,
        shadowPreset: toolDefaults.textShadowPreset,
        shadowColor: toolDefaults.textShadowColor,
        shadowBlur: toolDefaults.textShadowBlur,
        shadowOpacity: toolDefaults.textShadowOpacity,
        text: '',
      });
      addObject(textObj);
      setActiveTool('select');
      window.requestAnimationFrame(() => setEditingObjectId(textObj.id));
      return;
    }

    if (activeTool === 'shape') {
      setDraftShape({ start: snapped, current: snapped, shiftKey: e.evt.shiftKey });
      return;
    }

    if (activeTool === 'connector') {
      const hit = findConnectableAtPoint(worldPt);
      setDraftConnector({
        startObjectId: hit?.object.id ?? null,
        startAnchor: hit?.anchor ?? 'auto',
        startPoint: hit?.point ?? snapped,
        currentPoint: hit?.point ?? snapped,
        hoverTargetId: null,
        hoverTargetAnchor: 'auto',
      });
      return;
    }

    if (activeTool === 'freehand') {
      if (toolDefaults.freehandMode === 'eraser') {
        eraserActiveRef.current = { active: true, hitIds: new Set() };
        const radius = 14 / Math.max(0.4, viewport.scale);
        for (const obj of nonConnectorObjects) {
          if (
            obj.type === 'freehand' &&
            !obj.locked &&
            hitTestFreehandStroke(worldPt, obj.x, obj.y, obj.points, radius + obj.strokeWidth / 2)
          ) {
            eraserActiveRef.current.hitIds.add(obj.id);
          }
        }
        return;
      }

      const smoothing = toolDefaults.freehandSmoothing ?? 0.6;
      const minSampleDistance = Math.max(
        0.6,
        1.8 / Math.max(0.25, viewport.scale)
      );
      const stabilizer = new StrokeStabilizer(worldPt, {
        smoothing: toolDefaults.freehandMode === 'laser' ? 0.35 : smoothing,
        minSampleDistance,
      });
      const activeMode = toolDefaults.freehandMode;
      const effectiveStrokeStyle: BorderLineStyle =
        activeMode === 'dashed'
          ? toolDefaults.freehandStrokeStyle === 'solid'
            ? 'dashed'
            : toolDefaults.freehandStrokeStyle
          : toolDefaults.freehandStrokeStyle ?? 'solid';
      activeStrokeRef.current = {
        stabilizer,
        mode: activeMode,
        stroke: toolDefaults.freehandStroke,
        strokeWidth: toolDefaults.freehandWidth,
        smoothing,
        strokeStyle: effectiveStrokeStyle,
        tapered: Boolean(toolDefaults.freehandTapered),
        endArrow: Boolean(toolDefaults.freehandEndArrow),
        autoShape: Boolean(toolDefaults.freehandAutoShape),
        straightEnd: null,
      };
      setDraftStrokeMeta({
        origin: worldPt,
        mode: activeMode,
        stroke: toolDefaults.freehandStroke,
        strokeWidth: toolDefaults.freehandWidth,
        strokeStyle: effectiveStrokeStyle,
      });
      return;
    }

    if (activeTool === 'image') {
      onRequestImageUpload(snapped);
    }
  };

  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const worldPt = getPointerWorld({ x: e.evt.clientX, y: e.evt.clientY });

    if (panStateRef.current.active) {
      const dx = e.evt.clientX - panStateRef.current.lastScreen.x;
      const dy = e.evt.clientY - panStateRef.current.lastScreen.y;
      panStateRef.current.lastScreen = { x: e.evt.clientX, y: e.evt.clientY };
      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
        panStateRef.current.moved = true;
        panBy(dx, dy);
      }
    }

    if (marquee) {
      setMarquee((prev) => (prev ? { ...prev, current: worldPt } : null));
    }

    if (draftShape) {
      const snapped = settings.snapToGrid
        ? snapPoint(worldPt, settings.gridSize)
        : worldPt;
      setDraftShape((prev) =>
        prev ? { ...prev, current: snapped, shiftKey: e.evt.shiftKey } : null
      );
    }

    if (draftFrame) {
      const snapped = settings.snapToGrid
        ? snapPoint(worldPt, settings.gridSize)
        : worldPt;
      setDraftFrame((prev) => (prev ? { ...prev, current: snapped } : null));
    }

    if (draftConnector) {
      const hit = findConnectableAtPoint(worldPt, draftConnector.startObjectId);
      setDraftConnector((prev) =>
        prev
          ? {
              ...prev,
              currentPoint: hit?.point ?? worldPt,
              hoverTargetId: hit?.object.id ?? null,
              hoverTargetAnchor: hit?.anchor ?? 'auto',
            }
          : null
      );
    }

    if (activeStrokeRef.current) {
      const { stabilizer, mode } = activeStrokeRef.current;

      // Shift-Ruler straight line mode (15° angle snap!)
      if (e.evt.shiftKey && mode !== 'laser') {
        const origin = stabilizer.getOrigin();
        const snappedEnd = snapRulerEndpoint(origin, worldPt);
        activeStrokeRef.current.straightEnd = snappedEnd;
        const straightPts = [
          0,
          0,
          snappedEnd.x - origin.x,
          snappedEnd.y - origin.y,
        ];
        if (draftLineRef.current) {
          draftLineRef.current.points(straightPts);
          draftTipRef.current?.position({ x: snappedEnd.x, y: snappedEnd.y });
          draftLineRef.current.getLayer()?.batchDraw();
        }
      } else {
        activeStrokeRef.current.straightEnd = null;
        const nativeEvt = e.evt as MouseEvent & {
          getCoalescedEvents?: () => MouseEvent[];
        };
        const coalesced =
          typeof nativeEvt.getCoalescedEvents === 'function'
            ? nativeEvt.getCoalescedEvents()
            : null;
        const vp = useCanvasStore.getState().viewport;
        const rect = containerRef.current?.getBoundingClientRect();
        let updated = false;
        if (coalesced && coalesced.length > 0 && rect) {
          for (const sample of coalesced) {
            const pt = screenToWorld(
              { x: sample.clientX - rect.left, y: sample.clientY - rect.top },
              vp
            );
            if (stabilizer.addRawPoint(pt)) {
              updated = true;
            }
          }
        } else {
          updated = stabilizer.addRawPoint(worldPt);
        }

        if (updated && draftLineRef.current) {
          const pts = stabilizer.getPoints();
          draftLineRef.current.points(pts);
          if (draftTipRef.current && pts.length >= 2) {
            const origin = stabilizer.getOrigin();
            draftTipRef.current.position({
              x: origin.x + (pts[pts.length - 2] ?? 0),
              y: origin.y + (pts[pts.length - 1] ?? 0),
            });
          }
          draftLineRef.current.getLayer()?.batchDraw();
        }
      }
    }

    if (eraserActiveRef.current.active) {
      const radius = 14 / Math.max(0.4, viewport.scale);
      for (const obj of nonConnectorObjects) {
        if (
          obj.type === 'freehand' &&
          !obj.locked &&
          !eraserActiveRef.current.hitIds.has(obj.id) &&
          hitTestFreehandStroke(worldPt, obj.x, obj.y, obj.points, radius + obj.strokeWidth / 2)
        ) {
          eraserActiveRef.current.hitIds.add(obj.id);
        }
      }
    }

    broadcastLocalCursor(worldPt);
    // Avoid triggering 60fps React re-renders while actively drawing a freehand stroke
    if (!activeStrokeRef.current) {
      pendingCursorRef.current = worldPt;
      if (cursorRafRef.current === null) {
        cursorRafRef.current = window.requestAnimationFrame(() => {
          cursorRafRef.current = null;
          if (pendingCursorRef.current && !activeStrokeRef.current) {
            setCursorWorld(pendingCursorRef.current);
          }
        });
      }
    }
  };

  const handleStageMouseUp = () => {
    if (panStateRef.current.active) {
      const { startViewport, moved } = panStateRef.current;
      panStateRef.current.active = false;
      setIsPanning(false);
      if (moved) {
        commitViewportSnapshot(startViewport);
      }
    }

    if (marquee) {
      const box: Bounds = {
        minX: Math.min(marquee.start.x, marquee.current.x),
        minY: Math.min(marquee.start.y, marquee.current.y),
        maxX: Math.max(marquee.start.x, marquee.current.x),
        maxY: Math.max(marquee.start.y, marquee.current.y),
      };
      setMarquee(null);
      if (box.maxX - box.minX > 4 || box.maxY - box.minY > 4) {
        const hitIds = sortedObjects
          .filter((obj) => boundsIntersect(box, getObjectBounds(obj, objects)))
          .map((obj) => obj.id);
        setSelection(hitIds);
      }
    }

    if (draftShape) {
      const geom = computeDraftShapeGeometry(
        draftShape.start,
        draftShape.current,
        toolDefaults.shapeKind,
        draftShape.shiftKey
      );

      const created = createShapeObject({
        shapeKind: toolDefaults.shapeKind,
        x: geom.x,
        y: geom.y,
        width: geom.width,
        height: geom.height,
        rotation: geom.rotation,
        fill: geom.isLineLike ? 'transparent' : toolDefaults.shapeFill,
        stroke: toolDefaults.shapeStroke,
        strokeWidth: toolDefaults.shapeStrokeWidth,
      });
      setDraftShape(null);
      addObject(created);
      setActiveTool('select');
    }

    if (draftFrame) {
      const dx = draftFrame.current.x - draftFrame.start.x;
      const dy = draftFrame.current.y - draftFrame.start.y;
      const dragged = Math.hypot(dx, dy) >= 24;
      const preset =
        FRAME_PRESETS.find((p) => p.id === toolDefaults.framePreset) ??
        FRAME_PRESETS[0];

      const width = dragged ? Math.max(180, Math.abs(dx)) : preset.width;
      const height = dragged ? Math.max(120, Math.abs(dy)) : preset.height;
      const x = dragged
        ? Math.min(draftFrame.start.x, draftFrame.current.x)
        : Math.round(draftFrame.start.x - width / 2);
      const y = dragged
        ? Math.min(draftFrame.start.y, draftFrame.current.y)
        : Math.round(draftFrame.start.y - height / 2);

      const frameNumber = frameObjects.length + 1;
      const created = createFrameObject({
        title: `Frame ${frameNumber}`,
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
        fill: toolDefaults.frameFill,
        stroke: toolDefaults.frameStroke,
      });
      setDraftFrame(null);
      addObject(created);
      setActiveTool('select');
    }

    if (draftConnector) {
      const dist = Math.hypot(
        draftConnector.currentPoint.x - draftConnector.startPoint.x,
        draftConnector.currentPoint.y - draftConnector.startPoint.y
      );
      if (dist >= 16 || draftConnector.hoverTargetId) {
        const conn = createConnectorObject({
          connectorKind: toolDefaults.connectorKind,
          stroke: toolDefaults.connectorStroke,
          strokeWidth: toolDefaults.connectorStrokeWidth,
          startArrow: toolDefaults.connectorStartArrow,
          endArrow: toolDefaults.connectorEndArrow,
          lineStyle: toolDefaults.connectorLineStyle,
          customDash: toolDefaults.connectorCustomDash,
          animatedFlow: toolDefaults.connectorAnimatedFlow,
          curveStrength: toolDefaults.connectorCurveStrength,
          headScale: toolDefaults.connectorHeadScale,
          doubleGap: toolDefaults.connectorDoubleGap,
          labelStyle: toolDefaults.connectorLabelStyle,
          customStartSvgPath: toolDefaults.connectorCustomStartSvgPath,
          customEndSvgPath: toolDefaults.connectorCustomEndSvgPath,
          templateName: toolDefaults.connectorTemplateName,
          start: {
            objectId: draftConnector.startObjectId,
            anchor: draftConnector.startAnchor,
            x: Math.round(draftConnector.startPoint.x),
            y: Math.round(draftConnector.startPoint.y),
          },
          end: {
            objectId: draftConnector.hoverTargetId,
            anchor: draftConnector.hoverTargetAnchor,
            x: Math.round(draftConnector.currentPoint.x),
            y: Math.round(draftConnector.currentPoint.y),
          },
        });
        addObject(conn);
        setActiveTool('select');
      }
      setDraftConnector(null);
    }

    if (activeStrokeRef.current) {
      commitActiveFreehand();
    }

    if (eraserActiveRef.current.active) {
      const hitIds = Array.from(eraserActiveRef.current.hitIds);
      eraserActiveRef.current.active = false;
      eraserActiveRef.current.hitIds.clear();
      if (hitIds.length > 0) {
        deleteObjects(hitIds);
      }
    }
  };

  const handleStageContextMenu = (e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    const containerRect = containerRef.current?.getBoundingClientRect();
    const localX = containerRect ? e.evt.clientX - containerRect.left : e.evt.clientX;
    const localY = containerRect ? e.evt.clientY - containerRect.top : e.evt.clientY;
    const world = screenToWorld({ x: localX, y: localY }, viewport);
    openContextMenu({
      screenX: e.evt.clientX,
      screenY: e.evt.clientY,
      worldX: world.x,
      worldY: world.y,
    });
  };

  // Drag & drop image files from OS, In-Canvas Smart Web Browser, or external browser tabs
  const handleFileDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsFileDragging(false);
    if (!canEdit) return;

    const rect = containerRef.current?.getBoundingClientRect();
    const localX = rect ? e.clientX - rect.left : stageSize.width / 2;
    const localY = rect ? e.clientY - rect.top : stageSize.height / 2;
    const dropWorld = screenToWorld({ x: localX, y: localY }, viewport);

    // 1. OS local image files & local video files
    const allDroppedFiles = Array.from(e.dataTransfer.files);
    const imageFiles = allDroppedFiles.filter((f) => f.type.startsWith('image/'));
    const videoFiles = allDroppedFiles.filter((f) => isLocalVideoFile(f));

    if (imageFiles.length > 0 || videoFiles.length > 0) {
      let addedCount = 0;
      for (let i = 0; i < imageFiles.length; i += 1) {
        try {
          const imgObj = await readImageFileAsObject(
            imageFiles[i]!,
            {
              x: dropWorld.x + addedCount * 28,
              y: dropWorld.y + addedCount * 28,
            },
            board.id
          );
          addObject(imgObj);
          addedCount += 1;
        } catch {
          pushToast({
            title: `Could not load "${imageFiles[i]?.name}"`,
            variant: 'error',
          });
        }
      }

      for (let i = 0; i < videoFiles.length; i += 1) {
        const vFile = videoFiles[i]!;
        try {
          const uploaded = await uploadLocalVideoFile(vFile, board.id);
          const videoObj = createVideoObject({
            title: uploaded.title,
            src: uploaded.src,
            sourceKind: 'file',
            x: Math.round(dropWorld.x - 260 + addedCount * 28),
            y: Math.round(dropWorld.y - 190 + addedCount * 28),
          });
          addObject(videoObj);
          addedCount += 1;
        } catch {
          pushToast({
            title: `Gagal memuat video "${vFile.name}"`,
            variant: 'error',
          });
        }
      }

      if (addedCount > 0) {
        setActiveTool('select');
        const parts: string[] = [];
        if (imageFiles.length > 0) {
          parts.push(`${imageFiles.length} foto`);
        }
        if (videoFiles.length > 0) {
          parts.push(`${videoFiles.length} video`);
        }
        pushToast({
          title: `Ditambahkan ${parts.join(' & ')} ke kanvas`,
          variant: 'success',
        });
      }
      return;
    }

    // 2. Image dragged from In-Canvas Smart Web Browser OR external Chrome/Edge tab!
    const webImage = extractDroppedWebImagePayload(e.dataTransfer);
    if (webImage) {
      try {
        const imgObj = await createImageObjectFromUrl({
          url: webImage.url,
          fallbackDataUrl: webImage.fallbackDataUrl,
          alt: webImage.alt,
          fallbackWidth: webImage.width,
          fallbackHeight: webImage.height,
          worldCenter: dropWorld,
          boardId: board.id,
        });
        addObject(imgObj);
        setActiveTool('select');
        pushToast({
          title: `Foto "${imgObj.alt.slice(0, 28)}" ditambahkan ke kanvas`,
          variant: 'success',
        });
      } catch {
        pushToast({
          title: 'Gagal mengimpor foto dari web ke kanvas',
          variant: 'error',
        });
      }
    }
  };

  const editingObject = editingObjectId ? objects[editingObjectId] ?? null : null;
  const croppingObject =
    croppingObjectId && objects[croppingObjectId]?.type === 'image'
      ? (objects[croppingObjectId] as ImageObject)
      : null;

  const canDragObjects =
    canEdit && activeTool === 'select' && !isSpacePressed && !isPanning;
  const snappedCursor = settings.snapToGrid
    ? snapPoint(cursorWorld, settings.gridSize)
    : cursorWorld;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : activeTool === 'hand' || isSpacePressed
      ? 'cursor-grab'
      : activeTool === 'select'
        ? 'cursor-default'
        : 'cursor-crosshair';

  const bgColor = SURFACE_BG[theme][settings.canvasSurface];
  const customBg = settings.customBackground;
  const hasDarkBackground = useMemo(() => {
    if (!customBg || customBg.kind === 'surface') return false;
    if (customBg.kind === 'preset' && customBg.presetId) {
      return Boolean(
        BACKGROUND_PRESETS.find((p) => p.id === customBg.presetId)
          ?.isDarkThemeFriendly
      );
    }
    if (customBg.kind === 'image') {
      return customBg.veilMode === 'dark';
    }
    if (customBg.kind === 'solid' && customBg.color?.startsWith('#') && customBg.color.length === 7) {
      const r = parseInt(customBg.color.slice(1, 3), 16);
      const g = parseInt(customBg.color.slice(3, 5), 16);
      const b = parseInt(customBg.color.slice(5, 7), 16);
      return 0.299 * r + 0.587 * g + 0.114 * b < 110;
    }
    return false;
  }, [customBg]);

  // Lock Konva Transformer aspect ratio whenever any selected object has lockAspectRatio enabled (default true for images/stickers/emojis/GIFs)
  const transformerKeepRatio = useMemo(() => {
    const activeResizable = selectedIds
      .map((id) => objects[id])
      .filter(
        (o): o is BoardObject =>
          Boolean(o) &&
          o!.type !== 'connector' &&
          !o!.locked &&
          !isInteractiveFormatObject(o!)
      );
    if (activeResizable.length === 0) return false;
    return activeResizable.some(
      (o) => o.lockAspectRatio ?? o.type === 'image'
    );
  }, [selectedIds, objects]);

  const transformerAnchors = useMemo(
    () =>
      transformerKeepRatio
        ? ['top-left', 'top-right', 'bottom-left', 'bottom-right']
        : [
            'top-left',
            'top-center',
            'top-right',
            'middle-right',
            'middle-left',
            'bottom-left',
            'bottom-center',
            'bottom-right',
          ],
    [transformerKeepRatio]
  );

  // Show magnetic anchor ports on hovered connectable object when Connector tool is active
  const portHighlightObj =
    activeTool === 'connector'
      ? objects[draftConnector?.hoverTargetId ?? hoveredObjId ?? ''] ?? null
      : null;

  return (
    <div
      ref={containerRef}
      data-testid="infinite-canvas-container"
      data-total-objects={sortedObjects.length}
      data-rendered-objects={renderedObjectCount}
      onDragOver={(e) => {
        if (hasDroppableImageTypes(e.dataTransfer)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setIsFileDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFileDragging(false);
        }
      }}
      onDrop={handleFileDrop}
      className={`relative h-full w-full overflow-hidden select-none ${cursorClass}`}
      style={{ backgroundColor: bgColor }}
    >
      {/* Smart Custom Background Layer (Presets, Seamless Textures, Solid, or Auto-Safe Uploaded Photos) */}
      <CanvasBackgroundLayer
        background={customBg}
        fallbackColor={bgColor}
        isDark={isDark}
        viewport={viewport}
      />

      <Stage
        ref={stageRef}
        width={stageSize.width}
        height={stageSize.height}
        className="relative"
        onWheel={handleWheel}
        onMouseDown={handleStageMouseDown}
        onMouseMove={handleStageMouseMove}
        onMouseUp={handleStageMouseUp}
        onMouseLeave={() => broadcastLocalCursor(null)}
        onContextMenu={handleStageContextMenu}
      >
        {/* Layer 1: Adaptive Infinite Grid & Origin Axes */}
        <GridLayer
          viewport={viewport}
          stageSize={stageSize}
          gridStyle={settings.gridStyle}
          gridSize={settings.gridSize}
          showOriginGuides={settings.showOriginGuides}
          isDark={isDark}
          canvasSurface={settings.canvasSurface}
          hasDarkBackground={hasDarkBackground}
        />

        {/* Layer 2: Frames (background), Whiteboard Objects, & Smart Connectors (Viewport-Culled) */}
        <Layer
          x={viewport.x}
          y={viewport.y}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
        >
          {visibleFrameObjects.map((obj) => (
            <BoardObjectNode
              key={obj.id}
              object={
                liveTransforms[obj.id]
                  ? ({ ...obj, ...liveTransforms[obj.id] } as BoardObject)
                  : obj
              }
              isSelected={selectedIds.includes(obj.id)}
              isEditing={editingObjectId === obj.id}
              canDrag={canDragObjects}
              lowDetail={lowDetailMode}
              registerNodeRef={registerNodeRef}
              onSelect={selectObject}
              onStartEdit={handleStartEditObj}
              onDragStartObj={handleDragStartObj}
              onDragMoveObj={handleDragMoveObj}
              onDragEndObj={handleDragEndObj}
              onTransformEndObj={noopTransformEnd}
              onContextMenuObj={handleContextMenuObj}
              onHoverChange={setHoveredObjId}
            />
          ))}

          {visibleContentObjects.map((obj) => {
            if (obj.type === 'browser' && obj.dockSide) {
              return null;
            }
            const livePos = isInteractiveFormatObject(obj)
              ? liveDragPositions[obj.id]
              : undefined;
            const liveTransform = liveTransforms[obj.id];
            const effectiveObj =
              liveTransform || livePos
                ? ({
                    ...obj,
                    ...(livePos ? { x: livePos.x, y: livePos.y } : {}),
                    ...(liveTransform ?? {}),
                  } as BoardObject)
                : obj;
            return (
              <BoardObjectNode
                key={obj.id}
                object={effectiveObj}
                isSelected={selectedIds.includes(obj.id)}
                isEditing={editingObjectId === obj.id}
                isCropping={croppingObjectId === obj.id}
                formatOverlayActive={viewport.scale >= 0.15}
                canDrag={canDragObjects}
                lowDetail={lowDetailMode}
                registerNodeRef={registerNodeRef}
                onSelect={selectObject}
                onStartEdit={handleStartEditObj}
                onDragStartObj={handleDragStartObj}
                onDragMoveObj={handleDragMoveObj}
                onDragEndObj={handleDragEndObj}
                onTransformEndObj={noopTransformEnd}
                onContextMenuObj={handleContextMenuObj}
                onHoverChange={setHoveredObjId}
              />
            );
          })}

          {visibleConnectorObjects.map((conn) => (
            <ConnectorNode
              key={conn.id}
              connector={
                (liveObjectsMap[conn.id] as ConnectorObject | undefined) ?? conn
              }
              objects={liveObjectsMap}
              isSelected={selectedIds.includes(conn.id)}
              isEditing={editingObjectId === conn.id}
              isDark={isDark}
              onSelect={selectObject}
              onStartEdit={handleStartEditObj}
              onContextMenuObj={handleContextMenuObj}
              onEndpointDragEnd={handleConnectorEndpointDragEnd}
              onControlPointDragEnd={handleConnectorControlPointDragEnd}
            />
          ))}
        </Layer>

        {/* Layer 3: Selection Transformer, Marquee, Anchor Ports & Live Authoring Previews */}
        <Layer
          x={viewport.x}
          y={viewport.y}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
        >
          {/* Konva Transformer */}
          <Transformer
            ref={transformerRef}
            rotateEnabled
            keepRatio={transformerKeepRatio}
            enabledAnchors={transformerAnchors}
            borderStroke="#4f46e5"
            borderStrokeWidth={1.5}
            anchorStroke="#4f46e5"
            anchorFill="#ffffff"
            anchorSize={8}
            anchorCornerRadius={2}
            padding={4}
            onTransformStart={handleTransformerStart}
            onTransform={handleTransformerTransform}
            onTransformEnd={handleTransformerEnd}
            boundBoxFunc={(oldBox, newBox) => {
              if (Math.abs(newBox.width) < 16 || Math.abs(newBox.height) < 6) {
                return oldBox;
              }
              return newBox;
            }}
          />

          {/* Marquee Multi-Selection Box */}
          {marquee && (
            <Rect
              x={Math.min(marquee.start.x, marquee.current.x)}
              y={Math.min(marquee.start.y, marquee.current.y)}
              width={Math.abs(marquee.current.x - marquee.start.x)}
              height={Math.abs(marquee.current.y - marquee.start.y)}
              fill="rgba(79, 70, 229, 0.1)"
              stroke="#4f46e5"
              strokeWidth={1.25 / Math.max(0.4, viewport.scale)}
              dash={[5, 3]}
              listening={false}
            />
          )}

          {/* Live Shape Creation Preview — matches exact geometry & 360° drag direction */}
          {draftShape &&
            (() => {
              const geom = computeDraftShapeGeometry(
                draftShape.start,
                draftShape.current,
                toolDefaults.shapeKind,
                draftShape.shiftKey
              );
              const fill =
                toolDefaults.shapeFill === 'transparent'
                  ? undefined
                  : toolDefaults.shapeFill;
              const stroke = toolDefaults.shapeStroke;
              const sw = Math.max(2, toolDefaults.shapeStrokeWidth);

              if (toolDefaults.shapeKind === 'line') {
                return (
                  <Line
                    points={[
                      geom.lineStart.x,
                      geom.lineStart.y,
                      geom.lineEnd.x,
                      geom.lineEnd.y,
                    ]}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={[6, 4]}
                    lineCap="round"
                    opacity={0.85}
                    listening={false}
                  />
                );
              }

              if (toolDefaults.shapeKind === 'arrow') {
                return (
                  <Arrow
                    points={[
                      geom.lineStart.x,
                      geom.lineStart.y,
                      geom.lineEnd.x,
                      geom.lineEnd.y,
                    ]}
                    stroke={stroke}
                    fill={stroke}
                    strokeWidth={sw}
                    pointerLength={12}
                    pointerWidth={10}
                    dash={[6, 4]}
                    lineCap="round"
                    opacity={0.85}
                    listening={false}
                  />
                );
              }

              if (
                toolDefaults.shapeKind === 'circle' ||
                toolDefaults.shapeKind === 'ellipse'
              ) {
                return (
                  <Ellipse
                    x={geom.x + geom.width / 2}
                    y={geom.y + geom.height / 2}
                    radiusX={Math.max(2, geom.width / 2)}
                    radiusY={Math.max(2, geom.height / 2)}
                    fill={fill}
                    opacity={0.6}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={[5, 4]}
                    listening={false}
                  />
                );
              }

              if (toolDefaults.shapeKind === 'triangle') {
                return (
                  <Line
                    points={[
                      geom.x + geom.width / 2,
                      geom.y,
                      geom.x + geom.width,
                      geom.y + geom.height,
                      geom.x,
                      geom.y + geom.height,
                    ]}
                    closed
                    fill={fill}
                    opacity={0.6}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={[5, 4]}
                    lineJoin="round"
                    listening={false}
                  />
                );
              }

              if (toolDefaults.shapeKind === 'diamond') {
                return (
                  <Line
                    points={[
                      geom.x + geom.width / 2,
                      geom.y,
                      geom.x + geom.width,
                      geom.y + geom.height / 2,
                      geom.x + geom.width / 2,
                      geom.y + geom.height,
                      geom.x,
                      geom.y + geom.height / 2,
                    ]}
                    closed
                    fill={fill}
                    opacity={0.6}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={[5, 4]}
                    lineJoin="round"
                    listening={false}
                  />
                );
              }

              if (toolDefaults.shapeKind === 'polygon') {
                const radius = Math.max(2, Math.min(geom.width, geom.height) / 2);
                return (
                  <RegularPolygon
                    x={geom.x + geom.width / 2}
                    y={geom.y + geom.height / 2}
                    sides={6}
                    radius={radius}
                    scaleX={geom.width / (radius * 2 || 1)}
                    scaleY={geom.height / (radius * 2 || 1)}
                    fill={fill}
                    opacity={0.6}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={[5, 4]}
                    lineJoin="round"
                    listening={false}
                  />
                );
              }

              return (
                <Rect
                  x={geom.x}
                  y={geom.y}
                  width={Math.max(4, geom.width)}
                  height={Math.max(4, geom.height)}
                  fill={fill}
                  opacity={0.6}
                  stroke={stroke}
                  strokeWidth={sw}
                  dash={[5, 4]}
                  cornerRadius={
                    toolDefaults.shapeKind === 'rounded-rectangle' ? 14 : 0
                  }
                  listening={false}
                />
              );
            })()}

          {/* Live Frame Creation Preview */}
          {draftFrame && (
            <Rect
              x={Math.min(draftFrame.start.x, draftFrame.current.x)}
              y={Math.min(draftFrame.start.y, draftFrame.current.y)}
              width={Math.max(20, Math.abs(draftFrame.current.x - draftFrame.start.x))}
              height={Math.max(20, Math.abs(draftFrame.current.y - draftFrame.start.y))}
              fill={toolDefaults.frameFill}
              opacity={0.6}
              stroke="#4f46e5"
              strokeWidth={2}
              dash={[8, 5]}
              cornerRadius={12}
              listening={false}
            />
          )}

          {/* Live Connector Preview */}
          {draftConnector && (
            <DraftConnectorPreview
              start={draftConnector.startPoint}
              end={draftConnector.currentPoint}
              kind={toolDefaults.connectorKind}
              stroke={toolDefaults.connectorStroke}
              strokeWidth={toolDefaults.connectorStrokeWidth}
              startArrow={toolDefaults.connectorStartArrow}
              endArrow={toolDefaults.connectorEndArrow}
              lineStyle={toolDefaults.connectorLineStyle}
              customDash={toolDefaults.connectorCustomDash}
              headScale={toolDefaults.connectorHeadScale}
              customStartSvgPath={toolDefaults.connectorCustomStartSvgPath}
              customEndSvgPath={toolDefaults.connectorCustomEndSvgPath}
            />
          )}

          {/* Magnetic Connector Anchor Ports */}
          {portHighlightObj && isConnectableObject(portHighlightObj) && (
            <>
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => {
                const pt = getObjectAnchors(portHighlightObj)[side];
                return (
                  <Circle
                    key={side}
                    x={pt.x}
                    y={pt.y}
                    radius={5 / Math.max(0.5, viewport.scale)}
                    fill="#ffffff"
                    stroke="#4f46e5"
                    strokeWidth={2 / Math.max(0.5, viewport.scale)}
                    listening={false}
                  />
                );
              })}
            </>
          )}

          {/* Fading Laser Pointer Comet Trails */}
          {laserTrails.map((trail) => {
            const age = Math.max(0, laserNow - trail.createdAt);
            const alpha = Math.max(0, 1 - age / 1350);
            if (alpha <= 0.02) return null;
            return (
              <React.Fragment key={trail.id}>
                <Line
                  points={trail.points}
                  stroke={trail.color}
                  strokeWidth={8}
                  lineCap="round"
                  lineJoin="round"
                  tension={0.25}
                  opacity={alpha * 0.55}
                  shadowEnabled
                  shadowColor={trail.color}
                  shadowBlur={18}
                  shadowOpacity={alpha}
                  listening={false}
                  perfectDrawEnabled={false}
                />
                <Line
                  points={trail.points}
                  stroke="#ffffff"
                  strokeWidth={2.5}
                  lineCap="round"
                  lineJoin="round"
                  tension={0.25}
                  opacity={alpha}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              </React.Fragment>
            );
          })}

          {/* Live Freehand Stroke Preview (flicker-free imperative Konva Line) */}
          {draftStrokeMeta && (() => {
            const livePts =
              activeStrokeRef.current?.stabilizer.getPoints() ?? [0, 0];
            const tipX =
              draftStrokeMeta.origin.x +
              (livePts.length >= 2 ? (livePts[livePts.length - 2] ?? 0) : 0);
            const tipY =
              draftStrokeMeta.origin.y +
              (livePts.length >= 2 ? (livePts[livePts.length - 1] ?? 0) : 0);
            const isLaser = draftStrokeMeta.mode === 'laser';
            const isNeon = draftStrokeMeta.mode === 'neon';
            const isHighlighter = draftStrokeMeta.mode === 'highlighter';
            const strokeColor = isLaser
              ? draftStrokeMeta.stroke === '#0f172a'
                ? '#ef4444'
                : draftStrokeMeta.stroke
              : draftStrokeMeta.stroke;
            const liveDash =
              !isLaser &&
              draftStrokeMeta.strokeStyle &&
              draftStrokeMeta.strokeStyle !== 'solid'
                ? resolveBorderDash(
                    draftStrokeMeta.strokeStyle,
                    draftStrokeMeta.strokeWidth
                  )
                : undefined;
            return (
              <>
                <Line
                  ref={draftLineRef}
                  x={draftStrokeMeta.origin.x}
                  y={draftStrokeMeta.origin.y}
                  points={livePts}
                  stroke={strokeColor}
                  strokeWidth={
                    isLaser
                      ? 5
                      : draftStrokeMeta.mode === 'marker'
                        ? Math.max(4, draftStrokeMeta.strokeWidth * 1.25)
                        : draftStrokeMeta.strokeWidth
                  }
                  dash={liveDash}
                  lineCap={isHighlighter ? 'butt' : 'round'}
                  lineJoin="round"
                  tension={0.22}
                  opacity={isHighlighter ? 0.38 : 1}
                  shadowEnabled={isNeon || isLaser}
                  shadowColor={isNeon || isLaser ? strokeColor : undefined}
                  shadowBlur={isNeon || isLaser ? 16 : 0}
                  shadowOpacity={isNeon || isLaser ? 0.9 : 0}
                  perfectDrawEnabled={false}
                  listening={false}
                />
                <Circle
                  ref={draftTipRef}
                  x={tipX}
                  y={tipY}
                  radius={Math.max(
                    (isLaser ? 5 : draftStrokeMeta.strokeWidth) / 2 + 1.5,
                    3.5 / Math.max(0.35, viewport.scale)
                  )}
                  fill={isLaser ? '#ffffff' : undefined}
                  stroke={strokeColor}
                  strokeWidth={1.4 / Math.max(0.35, viewport.scale)}
                  opacity={isLaser ? 0.95 : 0.6}
                  listening={false}
                />
              </>
            );
          })()}

          {/* Snap-to-Grid Target Reticle when authoring */}
          {settings.snapToGrid && !isPanning && !draftStrokeMeta && activeTool !== 'select' && activeTool !== 'hand' && (
            <Circle
              x={snappedCursor.x}
              y={snappedCursor.y}
              radius={4 / Math.max(0.35, viewport.scale)}
              stroke={isDark ? '#818cf8' : '#4f46e5'}
              strokeWidth={1.5 / Math.max(0.35, viewport.scale)}
              opacity={0.75}
              listening={false}
            />
          )}
        </Layer>

        {/* Layer 4: Live Remote Collaborator Cursors & Selection Outlines */}
        <CollaboratorCursorsLayer
          peers={peers}
          objects={liveObjectsMap}
          viewport={viewport}
        />
      </Stage>

      {/* Empty Canvas Welcome Hint (only for truly empty boards) */}
      {sortedObjects.length === 0 && !editingObject && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/75 px-6 py-4 text-center backdrop-blur-xs dark:border-slate-700/80 dark:bg-slate-900/70">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Empty infinite canvas
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Pick Sticky Note (<kbd className="font-mono-num">N</kbd>), Text (
              <kbd className="font-mono-num">T</kbd>), Shape (
              <kbd className="font-mono-num">S</kbd>), Pen (
              <kbd className="font-mono-num">D</kbd>), or drop an image here.
            </p>
          </div>
        </div>
      )}

      {/* World-Projected Inline Text Editor (streams real-time Yjs text updates) */}
      {editingObject && canEdit && (
        <InlineTextEditor
          object={editingObject}
          allObjects={objects}
          viewport={viewport}
          onLiveChange={(id, text) => updateLiveText(id, text)}
          onLiveSizeChange={(id, width, height) => {
            const cur = useBoardDocumentStore.getState().objects[id];
            if (
              cur &&
              cur.type === 'text' &&
              (cur.width !== width || cur.height !== height)
            ) {
              updateObject(id, { width, height }, { recordHistory: false });
            }
          }}
          onCommit={(id, text, fittedHeight, fittedWidth) => {
            const target = useBoardDocumentStore.getState().objects[id];
            if (target) {
              if (target.type === 'connector') {
                updateObject(id, { label: text.trim() }, { recordHistory: true });
              } else if (target.type === 'frame') {
                updateObject(id, { title: text.trim() || 'Frame' }, { recordHistory: true });
              } else if (target.type === 'text') {
                const hasVisualBg = hasTextBoxVisualBackground(target);
                if (!text.trim() && !hasVisualBg) {
                  deleteObjects([id]);
                } else {
                  const textPad = getTextBoxPadding({
                    hasVisualBg,
                    backgroundStyle: target.backgroundStyle,
                    borderWidth: target.borderWidth,
                  });
                  const allowAutoWidth = target.autoWidth !== false;
                  const nextW =
                    allowAutoWidth && fittedWidth !== undefined
                      ? fittedWidth
                      : target.width;
                  const estimatedH = estimateTextBoxHeight({
                    text,
                    width: nextW,
                    fontSize: target.fontSize,
                    fontFamily: target.fontFamily,
                    fontWeight: target.fontWeight,
                    fontStyle: target.fontStyle,
                    lineHeight: target.lineHeight,
                    letterSpacing: target.letterSpacing,
                    textTransform: target.textTransform,
                    padding: textPad,
                  });
                  updateObject(
                    id,
                    {
                      text,
                      width: nextW,
                      height:
                        fittedHeight !== undefined
                          ? Math.max(fittedHeight, estimatedH)
                          : estimatedH,
                    },
                    { recordHistory: true }
                  );
                }
              } else if (target.type === 'sticky' || target.type === 'shape') {
                updateObject(id, { text }, { recordHistory: true });
              }
            }
            setEditingObjectId(null);
          }}
          onCancel={() => {
            if (editingObjectId) {
              const target =
                useBoardDocumentStore.getState().objects[editingObjectId];
              if (isEmptyGhostTextBox(target)) {
                deleteObjects([editingObjectId]);
              }
            }
            setEditingObjectId(null);
          }}
        />
      )}

      {/* World-Projected Live Animated GIFs & Stickers */}
      <AnimatedMediaOverlay
        images={visibleAnimatedImages}
        viewport={viewport}
        croppingObjectId={croppingObjectId}
      />

      {/* World-Projected Interactive Formats (Doc, Table, Kanban, Timeline, Matrix, Prototype) */}
      <InteractiveFormatsOverlay
        objects={visibleFormatObjects}
        viewport={viewport}
        selectedIds={selectedIds}
        canEdit={canEdit}
        interactive={
          activeTool === 'select' && !isSpacePressed && !isPanning && !marquee
        }
        dockInteractive={!isPanning && !marquee}
      />

      {/* World-Projected Workshop Overlays (Comment Pins, Voting Badges) */}
      {overlays}

      {/* Interactive Image Crop Overlay */}
      {croppingObject && (
        <ImageCropOverlay
          image={croppingObject}
          viewport={viewport}
          containerSize={stageSize}
          onApply={(patch) => {
            updateObject(croppingObject.id, patch, { recordHistory: true });
            setCroppingObjectId(null);
            pushToast({
              title: patch.crop || patch.cropShape
                ? 'Crop gambar diterapkan'
                : 'Crop gambar di-reset',
              variant: 'success',
            });
          }}
          onCancel={() => setCroppingObjectId(null)}
        />
      )}

      {/* Drag-and-Drop Image Overlay (OS files + In-Canvas Browser + External Browser Tabs) */}
      {isFileDragging && (
        <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-sky-500 bg-sky-500/8 backdrop-blur-[1px]">
          <div className="rounded-2xl bg-white/95 px-6 py-4 text-center shadow-xl dark:bg-slate-900/95">
            <p className="text-sm font-semibold text-sky-600 dark:text-sky-400">
              Lepas foto atau video di sini untuk menempel ke kanvas
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mendukung foto, video lokal (.mp4/.webm/.mov), Smart Web Browser, dan drag foto dari Chrome/Edge
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
