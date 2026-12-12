import {
  formatZoomPercent,
  getObjectsBounds,
  isInteractiveFormatObject,
  screenToWorld,
  snapPoint,
  type ArrowheadKind,
  type BoardObject,
  type BorderLineStyle,
  type ConnectorKind,
  type ConnectorLabelStyle,
  type ConnectorLineStyle,
  type ConnectorObject,
  type FreehandToolMode,
  type GridStyle,
  type ImageFrameStyle,
  type MatrixPreset,
  type ShapeKind,
  type StickyNoteShape,
  type StickyNoteStyle,
  type TextAlign,
  type TextBackgroundStyle,
  type WheelMode,
} from '@openboard/shared';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  ArrowUpToLine,
  Bold,
  Code2,
  Compass,
  Copy,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Group,
  Image as ImageIcon,
  Italic,
  Layers,
  Link2,
  Link2Off,
  Lock,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Strikethrough,
  Trash2,
  Underline,
  Ungroup,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import React from 'react';
import { useAuthStore } from '../../store/authStore';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { STARTER_WORLD_BOUNDS, useCanvasStore } from '../../store/canvasStore';
import { useToastStore } from '../../store/toastStore';
import {
  extractTextToolDefaultsFromObject,
  useUserSettingsStore,
} from '../../store/userSettingsStore';
import { processTextHighlightImage } from '../../utils/backgroundProcessor';
import {
  computeNaturalRatioFixPatch,
  computeResetCropPatch,
  isImageAspectDistorted,
} from '../../utils/imageCrop';
import {
  buildVariableStrokeOutline,
  recognizeSmartInkShape,
} from '../../utils/smartInk';
import {
  estimateTextBoxAutoSize,
  estimateTextBoxHeight,
  getTextBoxPadding,
  hasTextBoxVisualBackground,
} from '../../utils/textLayout';
import {
  applyListStyleToSelection,
  deriveGradientCompanionColor,
  hexToHsl,
  hslToHex,
  type ListFormatKind,
} from '../../utils/textListHelper';
import {
  createShapeObject,
  createStickyNote,
  FONT_FAMILIES,
  FRAME_FILL_PALETTE,
  FRAME_PRESETS,
  PEN_COLOR_PALETTE,
  SHAPE_FILL_PALETTE,
  STICKY_BADGE_PRESETS,
  STICKY_PALETTE,
  STICKY_SHAPE_PRESETS,
  STICKY_STYLE_OPTIONS,
  STROKE_PALETTE,
} from '../../utils/templateObjects';
import { MATRIX_PRESET_CONFIGS } from '../../utils/formatFactories';
import {
  ARROWHEAD_OPTIONS,
  CONNECTOR_LINE_STYLE_OPTIONS,
  CONNECTOR_PATH_OPTIONS,
} from './canvas/ConnectorNode';
import { CANVAS_TOOLS } from './LeftToolbar';
import { SelectionTransferBar } from './SelectionTransferBar';
import { SurfaceEffectsSection } from './SurfaceEffectsSection';

const TYPE_LABELS: Record<BoardObject['type'], string> = {
  sticky: 'Sticky Note',
  text: 'Text Box',
  shape: 'Shape',
  connector: 'Connector',
  freehand: 'Freehand Stroke',
  image: 'Image',
  frame: 'Frame',
  doc: 'Doc',
  table: 'Table',
  kanban: 'Kanban Board',
  timeline: 'Timeline',
  matrix: 'Matrix',
  prototype: 'Prototype',
  engage: 'Engage Activity',
  talktrack: 'Talktrack',
  flow_node: 'AI Flow Step',
  browser: 'Smart Web Browser',
  video: 'Video Reference',
  desktop_app: 'Windows Desktop App',
};

const NumericField: React.FC<{
  label: string;
  ariaLabel: string;
  value: number;
  min?: number;
  disabled?: boolean;
  onCommit: (next: number) => void;
}> = ({ label, ariaLabel, value, min, disabled, onCommit }) => {
  const [draft, setDraft] = React.useState(String(Math.round(value)));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(String(Math.round(value)));
    }
  }, [value, focused]);

  const applyValue = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
    onCommit(clamped);
  };

  return (
    <label className="block">
      <span className="mb-0.5 block text-[10px] text-slate-500">{label}</span>
      <input
        type="number"
        aria-label={ariaLabel}
        min={min}
        disabled={disabled}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() !== '' && next.trim() !== '-') {
            const parsed = Number(next);
            if (Number.isFinite(parsed) && (min === undefined || parsed >= min)) {
              onCommit(parsed);
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          applyValue(draft);
          setDraft(String(Math.round(value)));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            applyValue(draft);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      />
    </label>
  );
};

interface PropertiesPanelProps {
  onOpenBackgroundStudio?: () => void;
  onOpenConnectorStudio?: () => void;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  onOpenBackgroundStudio,
  onOpenConnectorStudio,
}) => {
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const activeTool = useCanvasStore((s) => s.activeTool);
  const cursorWorld = useCanvasStore((s) => s.cursorWorld);
  const settings = useCanvasStore((s) => s.settings);

  const updateSettings = useCanvasStore((s) => s.updateSettings);
  const togglePropertiesPanel = useCanvasStore((s) => s.togglePropertiesPanel);
  const zoomToPreset = useCanvasStore((s) => s.zoomToPreset);
  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const fitToContent = useCanvasStore((s) => s.fitToContent);

  const objects = useBoardDocumentStore((s) => s.objects);
  const selectedIds = useBoardDocumentStore((s) => s.selectedIds);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const updateObjects = useBoardDocumentStore((s) => s.updateObjects);
  const deleteObjects = useBoardDocumentStore((s) => s.deleteObjects);
  const setEditingObjectId = useBoardDocumentStore((s) => s.setEditingObjectId);
  const duplicateSelection = useBoardDocumentStore((s) => s.duplicateSelection);
  const groupSelection = useBoardDocumentStore((s) => s.groupSelection);
  const ungroupSelection = useBoardDocumentStore((s) => s.ungroupSelection);
  const reorderLayer = useBoardDocumentStore((s) => s.reorderLayer);
  const alignSelection = useBoardDocumentStore((s) => s.alignSelection);
  const toggleLockSelection = useBoardDocumentStore((s) => s.toggleLockSelection);
  const setCroppingObjectId = useBoardDocumentStore((s) => s.setCroppingObjectId);
  const editingObjectId = useBoardDocumentStore((s) => s.editingObjectId);
  const activeTextSelection = useBoardDocumentStore((s) => s.activeTextSelection);
  const setActiveTextSelection = useBoardDocumentStore(
    (s) => s.setActiveTextSelection
  );
  const updateToolDefaults = useBoardDocumentStore((s) => s.updateToolDefaults);
  const activeBoardId = useCanvasStore((s) => s.boardId);
  const pushToast = useToastStore((s) => s.pushToast);

  const autoRemember = useUserSettingsStore((s) => s.autoRemember);
  const setAutoRemember = useUserSettingsStore((s) => s.setAutoRemember);
  const savedProfiles = useUserSettingsStore((s) => s.savedProfiles);
  const savedTextStyles = useUserSettingsStore((s) => s.savedTextStyles);
  const saveCurrentAsDefault = useUserSettingsStore((s) => s.saveCurrentAsDefault);
  const saveWorkspaceProfile = useUserSettingsStore((s) => s.saveWorkspaceProfile);
  const applyWorkspaceProfile = useUserSettingsStore((s) => s.applyWorkspaceProfile);
  const deleteWorkspaceProfile = useUserSettingsStore(
    (s) => s.deleteWorkspaceProfile
  );
  const saveTextStylePreset = useUserSettingsStore((s) => s.saveTextStylePreset);
  const deleteTextStylePreset = useUserSettingsStore(
    (s) => s.deleteTextStylePreset
  );
  const resetAllDefaults = useUserSettingsStore((s) => s.resetAllDefaults);

  const [profileNameDraft, setProfileNameDraft] = React.useState('');
  const [textPresetNameDraft, setTextPresetNameDraft] = React.useState('');
  const [stickyTagDraft, setStickyTagDraft] = React.useState('');
  const lockedAspectRef = React.useRef<{ key: string; ratio: number } | null>(null);
  const textBgFileInputRef = React.useRef<HTMLInputElement>(null);

  if (!settings.showPropertiesPanel) {
    lockedAspectRef.current = null;
    return null;
  }

  const selectedObjects = selectedIds
    .map((id) => objects[id])
    .filter((o): o is BoardObject => Boolean(o));

  const singleObj = selectedObjects.length === 1 ? selectedObjects[0]! : null;
  if (!singleObj || singleObj.type === 'connector') {
    lockedAspectRef.current = null;
  }
  const hasGroup = selectedObjects.some((o) => Boolean(o.groupId));
  const allLocked =
    selectedObjects.length > 0 && selectedObjects.every((o) => o.locked);

  const handleFitBoard = () => {
    const all = Object.values(objects);
    const bounds = getObjectsBounds(all, objects) ?? STARTER_WORLD_BOUNDS;
    fitToContent(bounds);
  };

  const centerWorld = screenToWorld(
    { x: stageSize.width / 2, y: stageSize.height / 2 },
    viewport
  );
  const snappedCursor = settings.snapToGrid
    ? snapPoint(cursorWorld, settings.gridSize)
    : cursorWorld;
  const activeToolDef = CANVAS_TOOLS.find((t) => t.id === activeTool);

  return (
    <aside
      aria-label="Contextual properties panel"
      className="pointer-events-auto absolute top-3 right-3 bottom-4 z-20 flex w-[274px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xl shadow-slate-900/10 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {singleObj
              ? TYPE_LABELS[singleObj.type]
              : selectedObjects.length > 1
                ? `${selectedObjects.length} Objects Selected`
                : 'Canvas Properties'}
          </h2>
        </div>
        <button
          type="button"
          onClick={togglePropertiesPanel}
          aria-label="Close properties panel"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
        {selectedObjects.length > 0 ? (
          <>
            {/* Quick Actions Strip */}
            <div className="flex items-center justify-between gap-1 rounded-xl border border-slate-200/80 bg-slate-50/80 p-1.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1">
                {selectedObjects.length >= 2 && (
                  <button
                    type="button"
                    onClick={groupSelection}
                    title="Group selection (Ctrl+G)"
                    aria-label="Group selection"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <Group className="h-3.5 w-3.5" />
                  </button>
                )}
                {hasGroup && (
                  <button
                    type="button"
                    onClick={ungroupSelection}
                    title="Ungroup (Ctrl+Shift+G)"
                    aria-label="Ungroup selection"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    <Ungroup className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleLockSelection}
                  title={allLocked ? 'Unlock selection' : 'Lock selection'}
                  aria-label={allLocked ? 'Unlock selection' : 'Lock selection'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                    allLocked
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {allLocked ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => duplicateSelection()}
                  title="Duplicate (Ctrl+D)"
                  aria-label="Duplicate selection"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => deleteObjects(selectedIds)}
                title="Delete (Del)"
                aria-label="Delete selection"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {selectedObjects.length > 1 &&
              selectedObjects.some((o) => o.type !== 'browser') && (
                <SelectionTransferBar
                  objects={objects}
                  selectedIds={selectedIds}
                  compact
                />
              )}

            {/* Single Object Transform Controls */}
            {singleObj && singleObj.type !== 'connector' && (() => {
              const isAspectLocked =
                singleObj.lockAspectRatio ?? singleObj.type === 'image';
              const cropKey =
                singleObj.type === 'image' && singleObj.crop
                  ? `${singleObj.crop.x},${singleObj.crop.y},${singleObj.crop.width},${singleObj.crop.height}`
                  : '';
              const aspectKey = `${singleObj.id}:${cropKey}`;
              if (!isAspectLocked) {
                lockedAspectRef.current = null;
              } else if (lockedAspectRef.current?.key !== aspectKey) {
                lockedAspectRef.current = {
                  key: aspectKey,
                  ratio:
                    singleObj.height > 0 ? singleObj.width / singleObj.height : 1,
                };
              }
              const aspectRatio =
                lockedAspectRef.current?.ratio ??
                (singleObj.height > 0 ? singleObj.width / singleObj.height : 1);

              const commitWidth = (nextW: number) => {
                if (isAspectLocked && aspectRatio > 0) {
                  const nextH = Math.max(16, Math.round(nextW / aspectRatio));
                  updateObject(singleObj.id, { width: nextW, height: nextH });
                } else if (singleObj.type === 'text') {
                  const textPad = getTextBoxPadding({
                    hasVisualBg: hasTextBoxVisualBackground(singleObj),
                    backgroundStyle: singleObj.backgroundStyle,
                    borderWidth: singleObj.borderWidth,
                  });
                  const neededH = estimateTextBoxHeight({
                    text: singleObj.text,
                    width: nextW,
                    fontSize: singleObj.fontSize,
                    fontFamily: singleObj.fontFamily,
                    fontWeight: singleObj.fontWeight,
                    fontStyle: singleObj.fontStyle,
                    lineHeight: singleObj.lineHeight,
                    letterSpacing: singleObj.letterSpacing,
                    textTransform: singleObj.textTransform,
                    padding: textPad,
                  });
                  updateObject(singleObj.id, {
                    width: nextW,
                    height: neededH,
                    autoWidth: false,
                  });
                } else {
                  updateObject(singleObj.id, { width: nextW });
                }
              };

              const commitHeight = (nextH: number) => {
                if (isAspectLocked && aspectRatio > 0) {
                  const nextW = Math.max(16, Math.round(nextH * aspectRatio));
                  updateObject(singleObj.id, { width: nextW, height: nextH });
                } else {
                  updateObject(singleObj.id, { height: nextH });
                }
              };

              return (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Position &amp; Size
                    </span>
                    <button
                      type="button"
                      data-testid="aspect-ratio-lock-btn"
                      disabled={singleObj.locked}
                      aria-label={
                        isAspectLocked
                          ? 'Unlock aspect ratio'
                          : 'Lock aspect ratio'
                      }
                      aria-pressed={isAspectLocked}
                      title={
                        isAspectLocked
                          ? 'Rasio ukuran dikunci (proporsional). Klik untuk ubah bebas.'
                          : 'Rasio ukuran bebas. Klik untuk kunci proporsi Width & Height.'
                      }
                      onClick={() =>
                        updateObject(singleObj.id, {
                          lockAspectRatio: !isAspectLocked,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-40 ${
                        isAspectLocked
                          ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {isAspectLocked ? (
                        <>
                          <Link2 className="h-3 w-3" /> Ratio Locked
                        </>
                      ) : (
                        <>
                          <Link2Off className="h-3 w-3" /> Free Size
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <NumericField
                      label="X"
                      ariaLabel="Object X"
                      disabled={singleObj.locked}
                      value={singleObj.x}
                      onCommit={(v) => updateObject(singleObj.id, { x: v })}
                    />
                    <NumericField
                      label="Y"
                      ariaLabel="Object Y"
                      disabled={singleObj.locked}
                      value={singleObj.y}
                      onCommit={(v) => updateObject(singleObj.id, { y: v })}
                    />
                    <NumericField
                      label="Width"
                      ariaLabel="Object Width"
                      min={16}
                      disabled={singleObj.locked}
                      value={singleObj.width}
                      onCommit={commitWidth}
                    />
                    <NumericField
                      label="Height"
                      ariaLabel="Object Height"
                      min={4}
                      disabled={singleObj.locked}
                      value={singleObj.height}
                      onCommit={commitHeight}
                    />
                  </div>

                  <label className="block">
                    <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-500">
                      <span>Rotation</span>
                      <span className="font-mono-num">
                        {Math.round(singleObj.rotation)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Object Rotation"
                      min={-180}
                      max={180}
                      disabled={singleObj.locked}
                      value={Math.round(singleObj.rotation)}
                      onChange={(e) =>
                        updateObject(singleObj.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>
                </section>
              );
            })()}

            {/* Opacity (Single or Multi-Selection) */}
            <section>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">Opacity</span>
                <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                  {Math.round((singleObj?.opacity ?? selectedObjects[0]!.opacity) * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Object Opacity"
                min={10}
                max={100}
                step={5}
                value={Math.round((singleObj?.opacity ?? selectedObjects[0]!.opacity) * 100)}
                onChange={(e) => {
                  const opacity = Number(e.target.value) / 100;
                  const patches: Record<string, Partial<BoardObject>> = {};
                  for (const o of selectedObjects) {
                    patches[o.id] = { opacity };
                  }
                  updateObjects(patches);
                }}
                className="h-1.5 w-full accent-indigo-600"
              />
            </section>

            {/* Sticky Note Pro Inspector */}
            {singleObj?.type === 'sticky' && (() => {
              const STICKY_REACTION_EMOJIS = ['👍', '❤️', '🔥', '💡', '🎉', '👀'];
              const STICKY_LIST_STYLES: { id: ListFormatKind; label: string; title: string }[] = [
                { id: 'none', label: 'Off', title: 'Hapus list' },
                { id: 'bullet', label: '•', title: 'Bullet list' },
                { id: 'number', label: '1.', title: 'Numbered list' },
                { id: 'checklist', label: '☐', title: 'Checklist ([ ] )' },
              ];
              const currentStyle: StickyNoteStyle = singleObj.stickyStyle ?? 'classic';
              const currentShape: StickyNoteShape = singleObj.stickyShape ?? 'square';
              const currentTags = singleObj.tags ?? [];
              const currentReactions = singleObj.reactions ?? {};

              const pickAutoContrastText = (hex: string) => {
                const { l } = hexToHsl(hex);
                return l < 52 ? '#ffffff' : '#0f172a';
              };

              const updateStickyProp = (patch: Partial<typeof singleObj>) => {
                updateObject(singleObj.id, patch);
                if (autoRemember) {
                  const next = { ...singleObj, ...patch };
                  updateToolDefaults({
                    stickyFill: next.fill,
                    stickyTextColor: next.textColor,
                    stickyStyle: next.stickyStyle ?? 'classic',
                    stickyShape: next.stickyShape ?? 'square',
                    stickyFontFamily: next.fontFamily ?? 'Inter, sans-serif',
                    stickyFontSize: next.fontSize,
                    stickyHeaderBadge: next.headerBadge ?? '',
                    stickyShowAuthor: Boolean(next.showAuthor),
                  });
                }
              };

              const toggleReaction = (emoji: string) => {
                const next = { ...currentReactions };
                next[emoji] = (next[emoji] ?? 0) + 1;
                updateObject(singleObj.id, { reactions: next }, { recordHistory: true });
              };

              const addStickyTag = () => {
                const clean = stickyTagDraft.trim().replace(/^#+/, '');
                if (!clean || currentTags.includes(clean)) {
                  setStickyTagDraft('');
                  return;
                }
                updateObject(
                  singleObj.id,
                  { tags: [...currentTags.slice(0, 4), clean] },
                  { recordHistory: true }
                );
                setStickyTagDraft('');
              };

              const addSiblingSticky = () => {
                const author = useAuthStore.getState().user?.displayName || 'You';
                const sibling = createStickyNote({
                  x: singleObj.x + singleObj.width + 24,
                  y: singleObj.y,
                  width: singleObj.width,
                  height: singleObj.height,
                  fill: singleObj.fill,
                  textColor: singleObj.textColor,
                  fontSize: singleObj.fontSize,
                  fontFamily: singleObj.fontFamily,
                  fontWeight: singleObj.fontWeight,
                  fontStyle: singleObj.fontStyle,
                  textAlign: singleObj.textAlign,
                  stickyStyle: singleObj.stickyStyle,
                  stickyShape: singleObj.stickyShape,
                  headerBadge: singleObj.headerBadge,
                  showAuthor: singleObj.showAuthor,
                  authorName: singleObj.showAuthor ? author : undefined,
                  text: '',
                });
                addObject(sibling);
                window.requestAnimationFrame(() => setEditingObjectId(sibling.id));
              };

              return (
                <section
                  data-testid="sticky-pro-inspector"
                  className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  {/* 12 Colors + Custom Color Picker */}
                  <div>
                    <span className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Warna Note
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {STICKY_PALETTE.map((swatch) => (
                        <button
                          key={swatch.name}
                          type="button"
                          title={swatch.name}
                          onClick={() =>
                            updateStickyProp({
                              fill: swatch.fill,
                              textColor: swatch.text,
                            })
                          }
                          className={`h-6 w-6 rounded-lg border transition-transform ${
                            singleObj.fill === swatch.fill
                              ? 'scale-110 border-indigo-600 ring-2 ring-indigo-500/30'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                          style={{ backgroundColor: swatch.fill }}
                        />
                      ))}
                      <label
                        title="Pilih warna bebas"
                        className="relative inline-flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-gradient-to-tr from-amber-300 via-pink-400 to-indigo-500"
                      >
                        <input
                          type="color"
                          aria-label="Custom sticky color"
                          value={singleObj.fill}
                          onChange={(e) =>
                            updateStickyProp({
                              fill: e.target.value,
                              textColor: pickAutoContrastText(e.target.value),
                            })
                          }
                          className="absolute inset-0 cursor-pointer opacity-0"
                        />
                      </label>
                    </div>
                  </div>

                  {/* 7 Pro Card Styles */}
                  <div>
                    <span className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Gaya Kartu Sticky
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {STICKY_STYLE_OPTIONS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          data-testid={`sticky-style-${st.id}`}
                          onClick={() => updateStickyProp({ stickyStyle: st.id })}
                          className={`rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                            currentStyle === st.id
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4 Shape / Aspect Presets */}
                  <div>
                    <span className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Bentuk &amp; Proporsi
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {STICKY_SHAPE_PRESETS.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          data-testid={`sticky-shape-${sh.id}`}
                          onClick={() =>
                            updateStickyProp({
                              stickyShape: sh.id,
                              width: sh.width,
                              height: sh.height,
                            })
                          }
                          className={`rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                            currentShape === sh.id
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {sh.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Typography: 17 Fonts, Size, B/I, Align & Auto-List */}
                  <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40">
                    <select
                      aria-label="Sticky font family"
                      value={singleObj.fontFamily ?? 'Inter, sans-serif'}
                      onChange={(e) => updateStickyProp({ fontFamily: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {(['Sans', 'Serif', 'Handwriting', 'Display', 'Mono'] as const).map(
                        (cat) => (
                          <optgroup key={cat} label={cat}>
                            {FONT_FAMILIES.filter((f) => f.category === cat).map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </optgroup>
                        )
                      )}
                    </select>

                    <div className="flex items-center justify-between gap-1.5">
                      <select
                        aria-label="Sticky font size"
                        value={singleObj.fontSize}
                        onChange={(e) =>
                          updateStickyProp({ fontSize: Number(e.target.value) })
                        }
                        className="font-mono-num rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        {[11, 12, 14, 15, 18, 22, 26, 32].map((sz) => (
                          <option key={sz} value={sz}>
                            {sz} px
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-0.5 rounded-lg bg-white p-0.5 shadow-2xs dark:bg-slate-900">
                        <button
                          type="button"
                          aria-label="Bold sticky text"
                          onClick={() =>
                            updateStickyProp({
                              fontWeight:
                                singleObj.fontWeight === 'bold' ? 'normal' : 'bold',
                            })
                          }
                          className={`rounded-md p-1.5 ${
                            singleObj.fontWeight === 'bold'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          <Bold className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Italic sticky text"
                          onClick={() =>
                            updateStickyProp({
                              fontStyle:
                                singleObj.fontStyle === 'italic' ? 'normal' : 'italic',
                            })
                          }
                          className={`rounded-md p-1.5 ${
                            singleObj.fontStyle === 'italic'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          <Italic className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="inline-flex rounded-lg bg-white p-0.5 shadow-2xs dark:bg-slate-900">
                        {(
                          [
                            { a: 'left', icon: AlignLeft },
                            { a: 'center', icon: AlignCenter },
                            { a: 'right', icon: AlignRight },
                          ] as {
                            a: TextAlign;
                            icon: React.ComponentType<{ className?: string }>;
                          }[]
                        ).map(({ a, icon: Icon }) => (
                          <button
                            key={a}
                            type="button"
                            aria-label={`Align ${a}`}
                            onClick={() => updateStickyProp({ textAlign: a })}
                            className={`rounded-md p-1.5 ${
                              singleObj.textAlign === a
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-500'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Auto-List / Checklist Quick Formatting */}
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span className="text-[10px] font-medium text-slate-500">
                        List / Checklist
                      </span>
                      <div className="flex items-center gap-1">
                        {STICKY_LIST_STYLES.map((ls) => (
                          <button
                            key={ls.id}
                            type="button"
                            title={ls.title}
                            data-testid={`sticky-list-${ls.id}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const isEditingThis = editingObjectId === singleObj.id;
                              const sel =
                                isEditingThis &&
                                activeTextSelection?.objectId === singleObj.id
                                  ? activeTextSelection
                                  : null;
                              const res = applyListStyleToSelection(
                                singleObj.text,
                                ls.id,
                                sel ? { start: sel.start, end: sel.end } : undefined
                              );
                              updateObject(
                                singleObj.id,
                                { text: res.nextText },
                                { recordHistory: true }
                              );
                              if (isEditingThis) {
                                setActiveTextSelection({
                                  objectId: singleObj.id,
                                  start: res.nextStart,
                                  end: res.nextEnd,
                                });
                              }
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            {ls.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Header Badge / Priority Label */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Label / Badge Atas
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {STICKY_BADGE_PRESETS.map((badge) => (
                        <button
                          key={badge || 'none'}
                          type="button"
                          data-testid={`sticky-badge-${badge ? badge.slice(0, 6) : 'none'}`}
                          onClick={() =>
                            updateStickyProp({ headerBadge: badge || undefined })
                          }
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            (singleObj.headerBadge ?? '') === badge
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {badge || 'Off'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Emoji Reactions & Tags */}
                  <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        Reaksi Cepat
                      </span>
                      {Object.keys(currentReactions).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateObject(
                              singleObj.id,
                              { reactions: undefined },
                              { recordHistory: true }
                            )
                          }
                          className="text-[10px] text-rose-500 hover:underline"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {STICKY_REACTION_EMOJIS.map((em) => {
                        const count = currentReactions[em] ?? 0;
                        return (
                          <button
                            key={em}
                            type="button"
                            data-testid={`sticky-react-${em}`}
                            onClick={() => toggleReaction(em)}
                            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                              count > 0
                                ? 'border-indigo-400 bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                                : 'border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900'
                            }`}
                          >
                            <span>{em}</span>
                            {count > 0 && (
                              <span className="font-mono-num text-[10px]">{count}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Hashtag Chips */}
                    <div className="flex gap-1">
                      <input
                        type="text"
                        data-testid="sticky-tag-input"
                        value={stickyTagDraft}
                        onChange={(e) => setStickyTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addStickyTag();
                          }
                        }}
                        placeholder="#tag lalu Enter..."
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={addStickyTag}
                        className="rounded-lg bg-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200"
                      >
                        + Tag
                      </button>
                    </div>
                    {currentTags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {currentTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                          >
                            #{tag}
                            <button
                              type="button"
                              onClick={() =>
                                updateObject(
                                  singleObj.id,
                                  {
                                    tags: currentTags.filter((t) => t !== tag),
                                  },
                                  { recordHistory: true }
                                )
                              }
                              className="hover:text-rose-600"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Author Toggle */}
                    <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <span>Tampilkan nama penulis</span>
                      <input
                        type="checkbox"
                        checked={Boolean(singleObj.showAuthor)}
                        onChange={(e) => {
                          const author =
                            singleObj.authorName ||
                            useAuthStore.getState().user?.displayName ||
                            'You';
                          updateStickyProp({
                            showAuthor: e.target.checked,
                            authorName: e.target.checked ? author : singleObj.authorName,
                          });
                        }}
                        className="accent-indigo-600"
                      />
                    </label>
                  </div>

                  {/* Quick Miro-style Sibling Sticky Creation */}
                  <button
                    type="button"
                    data-testid="sticky-add-sibling-btn"
                    onClick={addSiblingSticky}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Sticky di Samping
                  </button>
                </section>
              );
            })()}

            {/* Text Inspector */}
            {singleObj?.type === 'text' && (() => {
              const TEXT_SIZE_PRESETS = [
                10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96,
              ];
              const TEXT_BG_SWATCHES = [
                { name: 'None', value: 'transparent' },
                { name: 'Butter', value: '#fef08a' },
                { name: 'Indigo', value: '#e0e7ff' },
                { name: 'Mint', value: '#d1fae5' },
                { name: 'Rose', value: '#ffe4e6' },
                { name: 'Sky', value: '#bae6fd' },
                { name: 'Violet', value: '#ede9fe' },
                { name: 'Dark', value: '#1e293b' },
              ];
              const TEXT_BG_STYLES: { id: TextBackgroundStyle; label: string }[] = [
                { id: 'solid', label: 'Solid' },
                { id: 'pill', label: 'Pill' },
                { id: 'outline', label: 'Outline' },
                { id: 'accent-bar', label: 'Callout' },
                { id: 'marker', label: 'Marker' },
                { id: 'gradient', label: 'Gradient' },
                { id: 'glass', label: 'Glass' },
                { id: 'sticker', label: 'Badge' },
                { id: 'image', label: 'Gambar' },
              ];
              const LIST_STYLES: { id: ListFormatKind; label: string; title: string }[] = [
                { id: 'none', label: 'Off', title: 'Hapus format list' },
                { id: 'bullet', label: '•', title: 'Bullet list (• )' },
                { id: 'dash', label: '-', title: 'Dash list (- )' },
                { id: 'star', label: '*', title: 'Asterisk list (* )' },
                { id: 'number', label: '1.', title: 'Numbered list (1. 2. 3.)' },
                { id: 'checklist', label: '☐', title: 'Checklist ([ ] )' },
              ];

              const syncRememberedTextStyle = (
                patch: Partial<typeof singleObj>
              ) => {
                if (!autoRemember) return;
                const merged = { ...singleObj, ...patch };
                updateToolDefaults(extractTextToolDefaultsFromObject(merged));
              };

              const updateTextProp = (patch: Partial<typeof singleObj>) => {
                const affectsBoxPadding =
                  'backgroundColor' in patch ||
                  'backgroundStyle' in patch ||
                  'backgroundImageSrc' in patch ||
                  'borderWidth' in patch;
                if (affectsBoxPadding) {
                  updateTextWithFit(patch);
                  return;
                }
                updateObject(singleObj.id, patch);
                syncRememberedTextStyle(patch);
              };

              const updateTextWithFit = (
                patch: Partial<typeof singleObj>,
                options?: { skipRemember?: boolean }
              ) => {
                const merged = { ...singleObj, ...patch };
                const pad = getTextBoxPadding({
                  hasVisualBg: hasTextBoxVisualBackground(merged),
                  backgroundStyle: merged.backgroundStyle,
                  borderWidth: merged.borderWidth,
                });
                const fitted = estimateTextBoxAutoSize({
                  text: merged.text,
                  currentWidth: merged.width,
                  autoWidth: merged.autoWidth !== false,
                  fontSize: merged.fontSize,
                  fontFamily: merged.fontFamily,
                  fontWeight: merged.fontWeight,
                  fontStyle: merged.fontStyle,
                  lineHeight: merged.lineHeight,
                  letterSpacing: merged.letterSpacing,
                  textTransform: merged.textTransform,
                  padding: pad,
                });
                updateObject(singleObj.id, {
                  ...patch,
                  width: fitted.width,
                  height: fitted.height,
                });
                if (!options?.skipRemember) {
                  syncRememberedTextStyle(patch);
                }
              };

              const sizeOptions = TEXT_SIZE_PRESETS.includes(singleObj.fontSize)
                ? TEXT_SIZE_PRESETS
                : [...TEXT_SIZE_PRESETS, singleObj.fontSize].sort((a, b) => a - b);

              const activeBgColor =
                singleObj.backgroundColor &&
                singleObj.backgroundColor !== 'transparent'
                  ? singleObj.backgroundColor
                  : '#fef08a';
              const activeBgStyle: TextBackgroundStyle =
                singleObj.backgroundStyle ?? 'solid';
              const hasActiveBg =
                activeBgStyle === 'image'
                  ? Boolean(singleObj.backgroundImageSrc)
                  : Boolean(
                      singleObj.backgroundColor &&
                        singleObj.backgroundColor !== 'transparent'
                    );
              const bgHsl = hexToHsl(activeBgColor);
              const currentLineHeight = singleObj.lineHeight ?? 1.35;
              const currentBgOpacity = singleObj.backgroundOpacity ?? 1;

              const handleTextBgImageSelected = async (
                file: File | undefined
              ) => {
                if (!file) return;
                try {
                  const src = await processTextHighlightImage(
                    file,
                    activeBoardId ?? undefined
                  );
                  updateTextProp({
                    backgroundStyle: 'image',
                    backgroundImageSrc: src,
                    backgroundOpacity: singleObj.backgroundOpacity ?? 1,
                  });
                  pushToast({
                    title: 'Gambar latar Text Box diterapkan',
                    variant: 'success',
                  });
                } catch (err) {
                  pushToast({
                    title:
                      err instanceof Error
                        ? err.message
                        : 'Gagal memuat gambar latar teks',
                    variant: 'error',
                  });
                }
              };

              return (
                <section className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Typography
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const pad = getTextBoxPadding({
                          hasVisualBg: hasTextBoxVisualBackground(singleObj),
                          backgroundStyle: singleObj.backgroundStyle,
                          borderWidth: singleObj.borderWidth,
                        });
                        const fitted = estimateTextBoxAutoSize({
                          text: singleObj.text,
                          currentWidth: singleObj.width,
                          autoWidth: true,
                          fontSize: singleObj.fontSize,
                          fontFamily: singleObj.fontFamily,
                          fontWeight: singleObj.fontWeight,
                          fontStyle: singleObj.fontStyle,
                          lineHeight: singleObj.lineHeight,
                          letterSpacing: singleObj.letterSpacing,
                          textTransform: singleObj.textTransform,
                          padding: pad,
                        });
                        updateObject(singleObj.id, {
                          width: fitted.width,
                          height: fitted.height,
                          autoWidth: true,
                        });
                      }}
                      title="Sesuaikan lebar & tinggi kotak agar pas dengan teks (seperti Miro/Figma)"
                      className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Auto-fit
                    </button>
                  </div>

                  {/* 17 Categorized Font Styles */}
                  <select
                    aria-label="Text font family"
                    value={singleObj.fontFamily}
                    onChange={(e) =>
                      updateTextWithFit({ fontFamily: e.target.value })
                    }
                    style={{ fontFamily: singleObj.fontFamily }}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    {(['Sans', 'Serif', 'Handwriting', 'Display', 'Mono'] as const).map(
                      (cat) => (
                        <optgroup key={cat} label={cat}>
                          {FONT_FAMILIES.filter((f) => f.category === cat).map(
                            (f) => (
                              <option
                                key={f.value}
                                value={f.value}
                                style={{ fontFamily: f.value }}
                              >
                                {f.label}
                              </option>
                            )
                          )}
                        </optgroup>
                      )
                    )}
                  </select>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Size
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease font size"
                        onClick={() =>
                          updateTextWithFit({
                            fontSize: Math.max(8, singleObj.fontSize - 2),
                          })
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <select
                        aria-label="Text font size"
                        value={singleObj.fontSize}
                        onChange={(e) =>
                          updateTextWithFit({ fontSize: Number(e.target.value) })
                        }
                        className="font-mono-num rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        {sizeOptions.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz} px
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Increase font size"
                        onClick={() =>
                          updateTextWithFit({
                            fontSize: Math.min(200, singleObj.fontSize + 2),
                          })
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Style (B, I, U, S) */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Style
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Toggle bold"
                        aria-pressed={singleObj.fontWeight === 'bold'}
                        onClick={() =>
                          updateTextWithFit({
                            fontWeight:
                              singleObj.fontWeight === 'bold' ? 'normal' : 'bold',
                          })
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                          singleObj.fontWeight === 'bold'
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Bold className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle italic"
                        aria-pressed={singleObj.fontStyle === 'italic'}
                        onClick={() =>
                          updateTextWithFit({
                            fontStyle:
                              singleObj.fontStyle === 'italic' ? 'normal' : 'italic',
                          })
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                          singleObj.fontStyle === 'italic'
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Italic className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle underline"
                        aria-pressed={singleObj.textDecoration === 'underline'}
                        onClick={() =>
                          updateTextProp({
                            textDecoration:
                              singleObj.textDecoration === 'underline'
                                ? 'none'
                                : 'underline',
                          })
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                          singleObj.textDecoration === 'underline'
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Underline className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle strikethrough"
                        aria-pressed={singleObj.textDecoration === 'line-through'}
                        onClick={() =>
                          updateTextProp({
                            textDecoration:
                              singleObj.textDecoration === 'line-through'
                                ? 'none'
                                : 'line-through',
                          })
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                          singleObj.textDecoration === 'line-through'
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Strikethrough className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Text Case (Aa / AA / aa) + Alignment */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {(
                        [
                          { id: 'none', label: 'Aa' },
                          { id: 'uppercase', label: 'AA' },
                          { id: 'lowercase', label: 'aa' },
                        ] as const
                      ).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={`Text case ${c.id}`}
                          onClick={() =>
                            updateTextProp({ textTransform: c.id })
                          }
                          className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                            (singleObj.textTransform ?? 'none') === c.id
                              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {(
                        [
                          { a: 'left', icon: AlignLeft },
                          { a: 'center', icon: AlignCenter },
                          { a: 'right', icon: AlignRight },
                        ] as {
                          a: TextAlign;
                          icon: React.ComponentType<{ className?: string }>;
                        }[]
                      ).map(({ a, icon: Icon }) => (
                        <button
                          key={a}
                          type="button"
                          aria-label={`Align text ${a}`}
                          onClick={() => updateTextProp({ textAlign: a })}
                          className={`rounded-md p-1.5 ${
                            singleObj.textAlign === a
                              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                              : 'text-slate-500'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Auto-List Prefix Formatter (• , - , * , 1. , [ ]) — selection-aware & hanging indent */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        Auto List
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {editingObjectId === singleObj.id
                          ? 'Hanya baris dipilih'
                          : 'Enter lanjut otomatis'}
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {LIST_STYLES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          title={item.title}
                          data-testid={`text-list-${item.id}`}
                          aria-label={`List style ${item.id}`}
                          onMouseDown={(e) => {
                            // Keep textarea focus & exact selected text range intact while clicking list buttons!
                            if (editingObjectId === singleObj.id) {
                              e.preventDefault();
                            }
                          }}
                          onClick={() => {
                            const sel =
                              editingObjectId === singleObj.id &&
                              activeTextSelection &&
                              activeTextSelection.objectId === singleObj.id
                                ? {
                                    start: activeTextSelection.start,
                                    end: activeTextSelection.end,
                                  }
                                : null;
                            const { nextText, nextStart, nextEnd } =
                              applyListStyleToSelection(
                                singleObj.text,
                                item.id,
                                sel
                              );
                            if (editingObjectId === singleObj.id) {
                              setActiveTextSelection({
                                objectId: singleObj.id,
                                start: nextStart,
                                end: nextEnd,
                              });
                            }
                            updateTextWithFit(
                              { text: nextText },
                              { skipRemember: true }
                            );
                          }}
                          className="rounded-md py-1 text-[11px] font-semibold text-slate-600 hover:bg-white hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-indigo-300"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Custom Line Spacing (Presets + Slider + Exact Input) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        Line spacing
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                        {[
                          { label: 'Tight', value: 1.15 },
                          { label: 'Normal', value: 1.35 },
                          { label: 'Loose', value: 1.65 },
                        ].map((sp) => (
                          <button
                            key={sp.label}
                            type="button"
                            onClick={() =>
                              updateTextWithFit({ lineHeight: sp.value })
                            }
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                              Math.abs(currentLineHeight - sp.value) < 0.03
                                ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                                : 'text-slate-500'
                            }`}
                          >
                            {sp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        aria-label="Custom line spacing slider"
                        data-testid="text-line-spacing-slider"
                        min={0.8}
                        max={3.0}
                        step={0.05}
                        value={currentLineHeight}
                        onChange={(e) =>
                          updateTextWithFit({ lineHeight: Number(e.target.value) })
                        }
                        className="h-1.5 flex-1 accent-indigo-600"
                      />
                      <input
                        type="number"
                        aria-label="Custom line spacing value"
                        data-testid="text-line-spacing-input"
                        min={0.8}
                        max={3.0}
                        step={0.05}
                        value={Number(currentLineHeight.toFixed(2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v >= 0.8 && v <= 3.5) {
                            updateTextWithFit({ lineHeight: v });
                          }
                        }}
                        className="font-mono-num w-14 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-center text-[11px] text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Letter Spacing Slider */}
                  <label className="block">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        Letter spacing
                      </span>
                      <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                        {singleObj.letterSpacing ?? 0} px
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Letter spacing"
                      min={-2}
                      max={10}
                      step={0.5}
                      value={singleObj.letterSpacing ?? 0}
                      onChange={(e) =>
                        updateTextProp({
                          letterSpacing: Number(e.target.value),
                        })
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>

                  {/* Text Color */}
                  <div>
                    <span className="mb-1.5 block text-[11px] text-slate-500">
                      Text color
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {STROKE_PALETTE.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateTextProp({ textColor: c })}
                          className={`h-5 w-5 rounded-full border ${
                            singleObj.textColor === c
                              ? 'scale-110 ring-2 ring-indigo-500'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom text color"
                        value={singleObj.textColor}
                        onChange={(e) =>
                          updateTextProp({ textColor: e.target.value })
                        }
                        className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                      />
                    </div>
                  </div>

                  {/* Highlight Background: Custom Color, Hue Slider, 9 Styles & Custom Image */}
                  <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Highlight Background
                      </span>
                      {hasActiveBg && (
                        <button
                          type="button"
                          onClick={() =>
                            updateTextProp({
                              backgroundColor: 'transparent',
                              backgroundStyle: 'solid',
                              backgroundImageSrc: undefined,
                            })
                          }
                          className="text-[10px] font-medium text-rose-500 hover:underline"
                        >
                          Hapus
                        </button>
                      )}
                    </div>

                    {/* Swatches + Custom Color Picker */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {TEXT_BG_SWATCHES.map((swatch) => {
                        const activeBg =
                          activeBgStyle !== 'image' &&
                          (singleObj.backgroundColor ?? 'transparent') ===
                            swatch.value;
                        return (
                          <button
                            key={swatch.name}
                            type="button"
                            title={swatch.name}
                            aria-label={`Text background ${swatch.name}`}
                            onClick={() =>
                              updateTextProp({
                                backgroundColor: swatch.value,
                                ...(activeBgStyle === 'image' &&
                                swatch.value !== 'transparent'
                                  ? { backgroundStyle: 'solid' }
                                  : {}),
                              })
                            }
                            className={`h-5 w-5 rounded-md border ${
                              activeBg
                                ? 'scale-110 ring-2 ring-indigo-500'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            style={{
                              backgroundColor:
                                swatch.value === 'transparent'
                                  ? '#ffffff'
                                  : swatch.value,
                              backgroundImage:
                                swatch.value === 'transparent'
                                  ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                                  : undefined,
                            }}
                          />
                        );
                      })}
                      <input
                        type="color"
                        aria-label="Custom highlight background color"
                        data-testid="text-bg-color-picker"
                        value={activeBgColor}
                        onChange={(e) =>
                          updateTextProp({
                            backgroundColor: e.target.value,
                            ...(activeBgStyle === 'image'
                              ? {}
                              : { backgroundStyle: activeBgStyle }),
                          })
                        }
                        className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                      />
                    </div>

                    {/* Rainbow Hue Slider ("Geser Warna") + Lightness Slider */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Geser Warna (Hue)
                        </span>
                        <span className="font-mono-num font-semibold text-slate-700 uppercase dark:text-slate-200">
                          {singleObj.backgroundColor &&
                          singleObj.backgroundColor !== 'transparent'
                            ? singleObj.backgroundColor
                            : 'None'}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Highlight background hue slider"
                        data-testid="text-bg-hue-slider"
                        min={0}
                        max={360}
                        step={1}
                        value={bgHsl.h}
                        onChange={(e) => {
                          const nextHex = hslToHex(
                            Number(e.target.value),
                            Math.max(55, bgHsl.s || 85),
                            Math.min(88, Math.max(30, bgHsl.l || 78))
                          );
                          updateTextProp({
                            backgroundColor: nextHex,
                          });
                        }}
                        style={{
                          background:
                            'linear-gradient(to right, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                        }}
                        className="h-2 w-full cursor-pointer appearance-none rounded-full"
                      />
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] text-slate-500">
                            Pastel ↔ Terang
                          </span>
                          <input
                            type="range"
                            aria-label="Highlight background lightness"
                            min={22}
                            max={94}
                            step={2}
                            value={bgHsl.l}
                            onChange={(e) => {
                              const nextHex = hslToHex(
                                bgHsl.h,
                                Math.max(50, bgHsl.s || 80),
                                Number(e.target.value)
                              );
                              updateTextProp({
                                backgroundColor: nextHex,
                              });
                            }}
                            className="h-1.5 w-full accent-indigo-600"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] text-slate-500">
                            BG Opacity ({Math.round(currentBgOpacity * 100)}%)
                          </span>
                          <input
                            type="range"
                            aria-label="Highlight background opacity"
                            min={10}
                            max={100}
                            step={5}
                            value={Math.round(currentBgOpacity * 100)}
                            onChange={(e) =>
                              updateTextProp({
                                backgroundOpacity: Number(e.target.value) / 100,
                              })
                            }
                            className="h-1.5 w-full accent-indigo-600"
                          />
                        </label>
                      </div>
                    </div>

                    {/* 9 Highlight Background Styles */}
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Style Background
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {TEXT_BG_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            data-testid={`text-bg-style-${st.id}`}
                            onClick={() => {
                              if (st.id === 'image') {
                                if (singleObj.backgroundImageSrc) {
                                  updateTextProp({
                                    backgroundStyle: 'image',
                                  });
                                } else {
                                  textBgFileInputRef.current?.click();
                                }
                                return;
                              }
                              const ensuredColor =
                                singleObj.backgroundColor &&
                                singleObj.backgroundColor !== 'transparent'
                                  ? singleObj.backgroundColor
                                  : '#fef08a';
                              updateTextProp({
                                backgroundStyle: st.id,
                                backgroundColor: ensuredColor,
                                ...(st.id === 'gradient' &&
                                !singleObj.backgroundSecondaryColor
                                  ? {
                                      backgroundSecondaryColor:
                                        deriveGradientCompanionColor(ensuredColor),
                                    }
                                  : {}),
                              });
                            }}
                            className={`rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                              activeBgStyle === st.id && hasActiveBg
                                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Secondary Gradient Color Picker */}
                    {activeBgStyle === 'gradient' && hasActiveBg && (
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] text-slate-500">
                          Warna Gradasi ke-2
                        </span>
                        <input
                          type="color"
                          aria-label="Gradient secondary color"
                          value={
                            singleObj.backgroundSecondaryColor ||
                            deriveGradientCompanionColor(activeBgColor)
                          }
                          onChange={(e) =>
                            updateTextProp({
                              backgroundSecondaryColor: e.target.value,
                            })
                          }
                          className="h-5 w-8 cursor-pointer rounded border border-slate-300 bg-transparent"
                        />
                      </div>
                    )}

                    {/* Custom Highlight Background Image Upload */}
                    <div className="pt-0.5">
                      <button
                        type="button"
                        data-testid="text-bg-upload-btn"
                        onClick={() => textBgFileInputRef.current?.click()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-500/15"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {singleObj.backgroundImageSrc
                          ? 'Ganti Gambar Background Teks'
                          : 'Upload Gambar untuk BG Teks'}
                      </button>
                      <input
                        ref={textBgFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        data-testid="text-bg-file-input"
                        aria-label="Upload text highlight background image"
                        onChange={(e) => {
                          void handleTextBgImageSelected(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </div>

                    {/* Unified Border / Stroke, Corner Radius & Shadow / Glow (matching Image panel) */}
                    <SurfaceEffectsSection
                      testIdPrefix="text"
                      values={singleObj}
                      accentColor={activeBgColor}
                      maxRadius={Math.min(singleObj.width, Math.max(32, singleObj.height)) / 2}
                      onChange={(patch) => updateTextProp(patch)}
                    />
                  </div>

                  {/* Save Text Style as Default & Reusable Text Style Presets */}
                  <div className="space-y-2 rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-2.5 dark:border-indigo-500/25 dark:bg-indigo-500/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                        Simpan Settingan Teks
                      </span>
                      <button
                        type="button"
                        data-testid="save-text-default-btn"
                        onClick={() => {
                          updateToolDefaults(
                            extractTextToolDefaultsFromObject(singleObj)
                          );
                          saveCurrentAsDefault();
                          pushToast({
                            title: 'Gaya teks disimpan sebagai default permanen',
                            variant: 'success',
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-700"
                      >
                        <Save className="h-2.5 w-2.5" />
                        Jadikan Default
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label="Text style preset name"
                        data-testid="text-style-preset-input"
                        placeholder="Nama gaya (mis. Judul)..."
                        value={textPresetNameDraft}
                        onChange={(e) => setTextPresetNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && textPresetNameDraft.trim()) {
                            saveTextStylePreset(textPresetNameDraft, singleObj);
                            setTextPresetNameDraft('');
                            pushToast({
                              title: 'Preset gaya teks tersimpan',
                              variant: 'success',
                            });
                          }
                        }}
                        className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        data-testid="save-text-style-preset-btn"
                        onClick={() => {
                          const saved = saveTextStylePreset(
                            textPresetNameDraft,
                            singleObj
                          );
                          setTextPresetNameDraft('');
                          pushToast({
                            title: `Preset "${saved.name}" tersimpan`,
                            variant: 'success',
                          });
                        }}
                        className="shrink-0 rounded-md border border-indigo-300 bg-white px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300"
                      >
                        + Preset
                      </button>
                    </div>

                    {savedTextStyles.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {savedTextStyles.map((preset) => (
                          <div
                            key={preset.id}
                            className="inline-flex items-center overflow-hidden rounded-md border border-slate-200 bg-white text-[10px] dark:border-slate-700 dark:bg-slate-900"
                          >
                            <button
                              type="button"
                              data-testid={`apply-text-preset-${preset.id}`}
                              onClick={() => {
                                updateTextWithFit({
                                  fontFamily: preset.fontFamily,
                                  fontSize: preset.fontSize,
                                  fontWeight: preset.fontWeight,
                                  fontStyle: preset.fontStyle,
                                  textDecoration: preset.textDecoration,
                                  textAlign: preset.textAlign,
                                  lineHeight: preset.lineHeight,
                                  letterSpacing: preset.letterSpacing,
                                  textTransform: preset.textTransform,
                                  textColor: preset.textColor,
                                  backgroundColor: preset.backgroundColor,
                                  backgroundStyle: preset.backgroundStyle,
                                  backgroundSecondaryColor:
                                    preset.backgroundSecondaryColor,
                                  backgroundOpacity: preset.backgroundOpacity,
                                  backgroundImageSrc: preset.backgroundImageSrc,
                                  borderColor: preset.borderColor,
                                  borderWidth: preset.borderWidth,
                                  borderStyle: preset.borderStyle,
                                  cornerRadius: preset.cornerRadius,
                                  shadowPreset: preset.shadowPreset,
                                  shadowColor: preset.shadowColor,
                                  shadowBlur: preset.shadowBlur,
                                  shadowOpacity: preset.shadowOpacity,
                                });
                              }}
                              className="flex items-center gap-1 px-1.5 py-0.5 font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/20"
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full border border-slate-300"
                                style={{
                                  backgroundColor:
                                    preset.backgroundColor !== 'transparent'
                                      ? preset.backgroundColor
                                      : preset.textColor,
                                }}
                              />
                              <span>{preset.name}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete preset ${preset.name}`}
                              onClick={() => deleteTextStylePreset(preset.id)}
                              className="px-1 py-0.5 text-slate-400 hover:text-rose-500"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Shape Inspector */}
            {singleObj?.type === 'shape' && (
              <section className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Shape Style
                  </span>
                  <select
                    aria-label="Shape kind"
                    value={singleObj.shapeKind}
                    onChange={(e) =>
                      updateObject(singleObj.id, {
                        shapeKind: e.target.value as ShapeKind,
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] capitalize dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="rectangle">Rectangle</option>
                    <option value="rounded-rectangle">Rounded Rect</option>
                    <option value="circle">Circle</option>
                    <option value="ellipse">Ellipse</option>
                    <option value="triangle">Triangle</option>
                    <option value="diamond">Diamond</option>
                    <option value="polygon">Polygon</option>
                    <option value="line">Line</option>
                    <option value="arrow">Arrow</option>
                  </select>
                </div>

                {singleObj.shapeKind === 'polygon' && (
                  <label className="block">
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                      <span>Polygon sides</span>
                      <span className="font-mono-num">{singleObj.sides ?? 6}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={10}
                      value={singleObj.sides ?? 6}
                      onChange={(e) =>
                        updateObject(singleObj.id, { sides: Number(e.target.value) })
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>
                )}

                {singleObj.shapeKind !== 'line' && singleObj.shapeKind !== 'arrow' && (
                  <div>
                    <span className="mb-1.5 block text-[11px] text-slate-500">Fill color</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SHAPE_FILL_PALETTE.map((fill) => (
                        <button
                          key={fill}
                          type="button"
                          title={fill}
                          onClick={() => updateObject(singleObj.id, { fill })}
                          className={`h-5 w-5 rounded-full border ${
                            singleObj.fill === fill
                              ? 'scale-110 ring-2 ring-indigo-500'
                              : 'border-slate-300'
                          }`}
                          style={{
                            backgroundColor: fill === 'transparent' ? '#ffffff' : fill,
                            backgroundImage:
                              fill === 'transparent'
                                ? 'linear-gradient(45deg, transparent 44%, #ef4444 45%, #ef4444 55%, transparent 56%)'
                                : undefined,
                          }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom fill color"
                        value={
                          singleObj.fill === 'transparent' ? '#e0e7ff' : singleObj.fill
                        }
                        onChange={(e) =>
                          updateObject(singleObj.id, { fill: e.target.value })
                        }
                        className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <span className="mb-1.5 block text-[11px] text-slate-500">Border color</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STROKE_PALETTE.map((stroke) => (
                      <button
                        key={stroke}
                        type="button"
                        onClick={() => updateObject(singleObj.id, { stroke })}
                        className={`h-5 w-5 rounded-full border ${
                          singleObj.stroke === stroke
                            ? 'scale-110 ring-2 ring-indigo-500'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: stroke }}
                      />
                    ))}
                  </div>
                </div>

                <label className="block">
                  <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                    <span>Border thickness</span>
                    <span className="font-mono-num">{singleObj.strokeWidth} px</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Border thickness"
                    min={0}
                    max={12}
                    step={1}
                    value={singleObj.strokeWidth}
                    onChange={(e) =>
                      updateObject(singleObj.id, {
                        strokeWidth: Number(e.target.value),
                      })
                    }
                    className="h-1.5 w-full accent-indigo-600"
                  />
                </label>
              </section>
            )}

            {/* Connector Inspector */}
            {singleObj?.type === 'connector' && (() => {
              const updateConnector = (patch: Partial<ConnectorObject>) => {
                updateObject(singleObj.id, patch, { recordHistory: true });
                if (autoRemember) {
                  const defPatch: Record<string, unknown> = {};
                  if (patch.connectorKind !== undefined) defPatch.connectorKind = patch.connectorKind;
                  if (patch.lineStyle !== undefined) defPatch.connectorLineStyle = patch.lineStyle;
                  if (patch.customDash !== undefined) defPatch.connectorCustomDash = patch.customDash;
                  if (patch.stroke !== undefined) defPatch.connectorStroke = patch.stroke;
                  if (patch.strokeWidth !== undefined) defPatch.connectorStrokeWidth = patch.strokeWidth;
                  if (patch.startArrow !== undefined) defPatch.connectorStartArrow = patch.startArrow;
                  if (patch.endArrow !== undefined) defPatch.connectorEndArrow = patch.endArrow;
                  if (patch.animatedFlow !== undefined) defPatch.connectorAnimatedFlow = patch.animatedFlow;
                  if (patch.curveStrength !== undefined) defPatch.connectorCurveStrength = patch.curveStrength;
                  if (patch.headScale !== undefined) defPatch.connectorHeadScale = patch.headScale;
                  if (patch.doubleGap !== undefined) defPatch.connectorDoubleGap = patch.doubleGap;
                  if (patch.labelStyle !== undefined) defPatch.connectorLabelStyle = patch.labelStyle;
                  if (Object.keys(defPatch).length > 0) {
                    updateToolDefaults(defPatch);
                  }
                }
              };

              return (
                <section
                  data-testid="connector-inspector"
                  className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Connector Style
                    </span>
                    {onOpenConnectorStudio && (
                      <button
                        type="button"
                        data-testid="inspector-open-connector-studio-btn"
                        onClick={onOpenConnectorStudio}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
                      >
                        <Code2 className="h-3 w-3" />
                        Custom / Code
                      </button>
                    )}
                  </div>

                  {/* 5 Path Geometry Variants */}
                  <div className="grid grid-cols-5 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                    {CONNECTOR_PATH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateConnector({ connectorKind: opt.id as ConnectorKind })
                        }
                        className={`rounded-md py-1 text-[10px] font-medium transition-colors ${
                          singleObj.connectorKind === opt.id
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* 5 Line Styles + Animated Flow */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-500">Line pattern</span>
                      <button
                        type="button"
                        data-testid="connector-animated-toggle"
                        aria-pressed={Boolean(singleObj.animatedFlow)}
                        onClick={() =>
                          updateConnector({ animatedFlow: !singleObj.animatedFlow })
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                          singleObj.animatedFlow
                            ? 'bg-cyan-500 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Play className="h-2.5 w-2.5" />
                        Flow {singleObj.animatedFlow ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {CONNECTOR_LINE_STYLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const patch: Partial<ConnectorObject> = {
                              lineStyle: opt.id as ConnectorLineStyle,
                            };
                            if (opt.id === 'custom' && !singleObj.customDash?.length) {
                              patch.customDash = [14, 5, 3, 5];
                            }
                            updateConnector(patch);
                          }}
                          className={`rounded-md py-1 text-[10px] font-medium ${
                            (singleObj.lineStyle ?? 'solid') === opt.id
                              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {(singleObj.lineStyle ?? 'solid') === 'custom' && (
                      <input
                        type="text"
                        aria-label="Custom dash pattern"
                        defaultValue={(singleObj.customDash ?? [14, 5, 3, 5]).join(', ')}
                        placeholder="14, 5, 3, 5"
                        onBlur={(e) => {
                          const nums = e.target.value
                            .split(/[,\s]+/)
                            .map((s) => Number(s.trim()))
                            .filter((n) => Number.isFinite(n) && n > 0 && n <= 120);
                          if (nums.length >= 2) {
                            updateConnector({ customDash: nums.slice(0, 8) });
                          }
                        }}
                        className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                      />
                    )}
                  </div>

                  {/* Start & End Arrowheads (10 shapes) + Swap Direction */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-500">Start head</span>
                        <select
                          aria-label="Start arrowhead"
                          data-testid="inspector-start-arrow-select"
                          value={singleObj.startArrow}
                          onChange={(e) =>
                            updateConnector({
                              startArrow: e.target.value as ArrowheadKind,
                              customStartSvgPath: undefined,
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                        >
                          {ARROWHEAD_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        data-testid="connector-swap-btn"
                        title="Balik arah panah (Swap Start ↔ End)"
                        aria-label="Swap connector direction"
                        onClick={() =>
                          updateObject(
                            singleObj.id,
                            {
                              start: { ...singleObj.end },
                              end: { ...singleObj.start },
                            },
                            { recordHistory: true }
                          )
                        }
                        className="mb-0.5 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </button>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-slate-500">End head</span>
                        <select
                          aria-label="End arrowhead"
                          data-testid="inspector-end-arrow-select"
                          value={singleObj.endArrow}
                          onChange={(e) =>
                            updateConnector({
                              endArrow: e.target.value as ArrowheadKind,
                              customEndSvgPath: undefined,
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                        >
                          {ARROWHEAD_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* Thickness, Head Size & Curve/Rail Sliders */}
                  <div className="space-y-2">
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                        <span>Thickness</span>
                        <span className="font-mono-num">{singleObj.strokeWidth} px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Connector thickness"
                        min={1}
                        max={12}
                        step={0.5}
                        value={singleObj.strokeWidth}
                        onChange={(e) =>
                          updateConnector({ strokeWidth: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                        <span>Arrowhead scale</span>
                        <span className="font-mono-num">
                          {(singleObj.headScale ?? 1).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Arrowhead scale"
                        min={0.6}
                        max={2.2}
                        step={0.05}
                        value={singleObj.headScale ?? 1}
                        onChange={(e) =>
                          updateConnector({ headScale: Number(e.target.value) })
                        }
                        className="h-1.5 w-full accent-indigo-600"
                      />
                    </label>
                    {singleObj.connectorKind === 'double' ? (
                      <label className="block">
                        <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                          <span>Double rail gap</span>
                          <span className="font-mono-num">
                            {singleObj.doubleGap ?? 6} px
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Double rail gap"
                          min={3}
                          max={16}
                          step={1}
                          value={singleObj.doubleGap ?? 6}
                          onChange={(e) =>
                            updateConnector({ doubleGap: Number(e.target.value) })
                          }
                          className="h-1.5 w-full accent-indigo-600"
                        />
                      </label>
                    ) : (
                      <label className="block">
                        <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                          <span>Curve / corner radius</span>
                          <span className="font-mono-num">
                            {(singleObj.curveStrength ?? 1).toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Curve strength"
                          min={0.3}
                          max={2}
                          step={0.1}
                          value={singleObj.curveStrength ?? 1}
                          onChange={(e) =>
                            updateConnector({ curveStrength: Number(e.target.value) })
                          }
                          className="h-1.5 w-full accent-indigo-600"
                        />
                      </label>
                    )}
                  </div>

                  {/* Bend Handle Reset */}
                  {singleObj.controlPoint ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateObject(
                          singleObj.id,
                          { controlPoint: null },
                          { recordHistory: true }
                        )
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset Lengkungan Manual
                    </button>
                  ) : (
                    <p className="text-[10px] text-slate-400">
                      Tip: Drag titik tengah garis di kanvas untuk membelokkan jalur secara manual.
                    </p>
                  )}

                  {/* Label & Badge Style */}
                  <div className="space-y-1.5">
                    <label className="block">
                      <span className="mb-1 block text-[10px] text-slate-500">Label</span>
                      <input
                        type="text"
                        value={singleObj.label ?? ''}
                        placeholder="Optional label..."
                        onChange={(e) =>
                          updateObject(singleObj.id, { label: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      {(['pill', 'solid', 'plain'] as ConnectorLabelStyle[]).map((ls) => (
                        <button
                          key={ls}
                          type="button"
                          onClick={() => updateConnector({ labelStyle: ls })}
                          className={`rounded-md py-0.5 text-[10px] font-medium capitalize ${
                            (singleObj.labelStyle ?? 'pill') === ls
                              ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {ls}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Stroke Color Swatches + Custom Color Picker */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STROKE_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateConnector({ stroke: c })}
                        className={`h-5 w-5 rounded-full border ${
                          singleObj.stroke === c
                            ? 'scale-110 ring-2 ring-indigo-500'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom connector color"
                      value={singleObj.stroke}
                      onChange={(e) => updateConnector({ stroke: e.target.value })}
                      className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                    />
                  </div>
                </section>
              );
            })()}

            {/* Freehand Pro Inspector */}
            {singleObj?.type === 'freehand' && (() => {
              const BRUSH_MODES: { id: FreehandToolMode; label: string }[] = [
                { id: 'pen', label: 'Pen' },
                { id: 'calligraphy', label: 'Calligraphy' },
                { id: 'highlighter', label: 'Highlighter' },
                { id: 'marker', label: 'Marker' },
                { id: 'neon', label: 'Neon' },
                { id: 'dashed', label: 'Dashed' },
              ];

              const applyBrushUpdate = (
                nextMode: FreehandToolMode,
                nextWidth: number,
                nextTapered: boolean
              ) => {
                const isVar =
                  nextMode === 'calligraphy' || (nextTapered && nextMode === 'pen');
                const outlinePoints = isVar
                  ? buildVariableStrokeOutline(
                      singleObj.points,
                      nextWidth,
                      nextMode === 'calligraphy' ? 'calligraphy' : 'tapered'
                    )
                  : undefined;
                updateObject(
                  singleObj.id,
                  {
                    mode: nextMode,
                    strokeWidth: nextWidth,
                    tapered: nextTapered || undefined,
                    outlinePoints,
                    glowColor: nextMode === 'neon' ? singleObj.stroke : undefined,
                    strokeStyle:
                      nextMode === 'dashed'
                        ? singleObj.strokeStyle && singleObj.strokeStyle !== 'solid'
                          ? singleObj.strokeStyle
                          : 'dashed'
                        : singleObj.strokeStyle,
                  },
                  { recordHistory: true }
                );
              };

              const convertStrokeToSmartShape = () => {
                const recognized = recognizeSmartInkShape(
                  singleObj.points,
                  { x: singleObj.x, y: singleObj.y },
                  { preferArrow: Boolean(singleObj.endArrow) }
                );
                if (!recognized) {
                  pushToast({
                    title: 'Goresan bebas tidak terdeteksi sebagai bentuk geometri',
                    description: 'Coba gambar lingkaran, kotak, segitiga, atau garis lurus.',
                    variant: 'info',
                  });
                  return;
                }
                const converted = createShapeObject({
                  shapeKind: recognized.shapeKind,
                  x: recognized.x,
                  y: recognized.y,
                  width: recognized.width,
                  height: recognized.height,
                  rotation: recognized.rotation,
                  fill: 'transparent',
                  stroke: singleObj.stroke,
                  strokeWidth: Math.max(2, singleObj.strokeWidth),
                });
                deleteObjects([singleObj.id]);
                addObject(converted);
                pushToast({
                  title: `Diubah ke Shape (${recognized.shapeKind.replace('-', ' ')})`,
                  variant: 'success',
                });
              };

              return (
                <section
                  data-testid="freehand-pro-inspector"
                  className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800"
                >
                  <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Jenis Kuas (Pen Pro)
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    {BRUSH_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`inspector-brush-${m.id}`}
                        onClick={() =>
                          applyBrushUpdate(
                            m.id,
                            singleObj.strokeWidth,
                            Boolean(singleObj.tapered)
                          )
                        }
                        className={`rounded-lg py-1 text-[10px] font-semibold transition-colors ${
                          singleObj.mode === m.id
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* 10 Colors + Custom Color Picker */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PEN_COLOR_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          updateObject(singleObj.id, {
                            stroke: c,
                            glowColor: singleObj.mode === 'neon' ? c : undefined,
                          })
                        }
                        className={`h-5 w-5 rounded-full border ${
                          singleObj.stroke === c
                            ? 'scale-110 ring-2 ring-indigo-500'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <label
                      title="Warna tinta bebas"
                      className="relative inline-flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-cyan-500"
                    >
                      <input
                        type="color"
                        aria-label="Custom freehand stroke color"
                        value={singleObj.stroke}
                        onChange={(e) =>
                          updateObject(singleObj.id, {
                            stroke: e.target.value,
                            glowColor:
                              singleObj.mode === 'neon' ? e.target.value : undefined,
                          })
                        }
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                  </div>

                  {/* Stroke Width */}
                  <label className="block">
                    <div className="mb-0.5 flex justify-between text-[11px] text-slate-500">
                      <span>Ketebalan Tinta</span>
                      <span className="font-mono-num">{singleObj.strokeWidth} px</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={36}
                      value={singleObj.strokeWidth}
                      onChange={(e) =>
                        applyBrushUpdate(
                          singleObj.mode,
                          Number(e.target.value),
                          Boolean(singleObj.tapered)
                        )
                      }
                      className="h-1.5 w-full accent-indigo-600"
                    />
                  </label>

                  {/* Line Pattern & Toggles */}
                  <div className="grid grid-cols-3 gap-1">
                    {(['solid', 'dashed', 'dotted'] as BorderLineStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          updateObject(singleObj.id, {
                            strokeStyle: st === 'solid' ? undefined : st,
                          })
                        }
                        className={`rounded-lg border py-1 text-[10px] font-semibold capitalize ${
                          (singleObj.strokeStyle ?? 'solid') === st
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                            : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid="inspector-freehand-taper"
                      onClick={() =>
                        applyBrushUpdate(
                          singleObj.mode,
                          singleObj.strokeWidth,
                          !singleObj.tapered
                        )
                      }
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        singleObj.tapered || singleObj.mode === 'calligraphy'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Ujung Taper
                    </button>
                    <button
                      type="button"
                      data-testid="inspector-freehand-arrow"
                      onClick={() =>
                        updateObject(
                          singleObj.id,
                          { endArrow: !singleObj.endArrow || undefined },
                          { recordHistory: true }
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        singleObj.endArrow
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Ujung Panah
                    </button>
                  </div>

                  {/* 1-Click Smart Shape Conversion */}
                  <button
                    type="button"
                    data-testid="inspector-convert-to-shape"
                    onClick={convertStrokeToSmartShape}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-700"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Rapikan ke Shape (Auto-Shape)
                  </button>
                </section>
              );
            })()}

            {/* Image Inspector */}
            {singleObj?.type === 'image' && (() => {
              const activeImgBgColor =
                singleObj.backgroundColor &&
                singleObj.backgroundColor !== 'transparent'
                  ? singleObj.backgroundColor
                  : '#ffffff';
              const activeFrameStyle: ImageFrameStyle =
                singleObj.frameStyle ?? 'none';
              const hasActiveFrame =
                activeFrameStyle !== 'none' ||
                Boolean(
                  singleObj.backgroundColor &&
                    singleObj.backgroundColor !== 'transparent'
                );
              const imgBgHsl = hexToHsl(activeImgBgColor);
              const imgBgOpacity = singleObj.backgroundOpacity ?? 1;
              const imgFramePadding =
                singleObj.framePadding ?? (hasActiveFrame ? 10 : 0);
              const hasAnyEffect =
                hasActiveFrame ||
                (singleObj.borderWidth ?? 0) > 0 ||
                singleObj.cornerRadius !== undefined ||
                (singleObj.shadowPreset && singleObj.shadowPreset !== 'none');

              const IMAGE_FRAME_SWATCHES = [
                { label: 'None', value: 'transparent' },
                { label: 'White', value: '#ffffff' },
                { label: 'Butter', value: '#fef08a' },
                { label: 'Sky', value: '#bae6fd' },
                { label: 'Mint', value: '#bbf7d0' },
                { label: 'Rose', value: '#fbcfe8' },
                { label: 'Lavender', value: '#ddd6fe' },
                { label: 'Ink', value: '#1e293b' },
              ] as const;

              const IMAGE_FRAME_STYLES: { id: ImageFrameStyle; label: string }[] = [
                { id: 'none', label: 'None' },
                { id: 'solid', label: 'Solid' },
                { id: 'pill', label: 'Pill' },
                { id: 'outline', label: 'Outline' },
                { id: 'polaroid', label: 'Polaroid' },
                { id: 'gradient', label: 'Gradient' },
                { id: 'glass', label: 'Glass' },
                { id: 'sticker', label: 'Sticker' },
              ];

              const isDistorted = isImageAspectDistorted(singleObj);
              const hasCropOrMask = Boolean(
                singleObj.crop ||
                  (singleObj.cropShape && singleObj.cropShape !== 'rect') ||
                  singleObj.flipX ||
                  singleObj.flipY
              );

              return (
                <section className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Image Controls
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Double-click gambar untuk crop
                    </span>
                  </div>
                  <p className="font-mono-num text-[11px] text-slate-500">
                    {singleObj.crop
                      ? `Crop: ${Math.round(singleObj.crop.width)} × ${Math.round(singleObj.crop.height)} px · Asli: ${singleObj.naturalWidth} × ${singleObj.naturalHeight}`
                      : `Original: ${singleObj.naturalWidth} × ${singleObj.naturalHeight} px`}
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={singleObj.locked}
                      onClick={() => setCroppingObjectId(singleObj.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Crop className="h-3.5 w-3.5" />
                      Crop image
                    </button>
                    <button
                      type="button"
                      disabled={singleObj.locked}
                      onClick={() =>
                        updateObject(
                          singleObj.id,
                          { flipX: !singleObj.flipX || undefined },
                          { recordHistory: true }
                        )
                      }
                      title="Balik Horizontal (Flip H)"
                      aria-label="Flip horizontal"
                      className={`inline-flex items-center justify-center rounded-xl border px-2 py-1.5 text-xs transition-colors disabled:opacity-50 ${
                        singleObj.flipX
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={singleObj.locked}
                      onClick={() =>
                        updateObject(
                          singleObj.id,
                          { flipY: !singleObj.flipY || undefined },
                          { recordHistory: true }
                        )
                      }
                      title="Balik Vertikal (Flip V)"
                      aria-label="Flip vertical"
                      className={`inline-flex items-center justify-center rounded-xl border px-2 py-1.5 text-xs transition-colors disabled:opacity-50 ${
                        singleObj.flipY
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                    </button>
                    {hasCropOrMask && (
                      <button
                        type="button"
                        disabled={singleObj.locked}
                        onClick={() =>
                          updateObject(
                            singleObj.id,
                            computeResetCropPatch(singleObj),
                            { recordHistory: true }
                          )
                        }
                        title="Reset crop & kembalikan rasio asli"
                        aria-label="Reset crop"
                        className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <SelectionTransferBar
                    objects={objects}
                    selectedIds={[singleObj.id]}
                  />
                  {isDistorted && !singleObj.locked && (
                    <button
                      type="button"
                      data-testid="image-fix-ratio-btn"
                      onClick={() =>
                        updateObject(
                          singleObj.id,
                          computeNaturalRatioFixPatch(singleObj),
                          { recordHistory: true }
                        )
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Rapikan Rasio Asli (Anti-Lonjong)
                    </button>
                  )}

                  {/* Highlight Frame, Border (Stroke), Corner Radius & Shadow / Glow */}
                  <div
                    data-testid="image-effects-panel"
                    className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-slate-800/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Frame, Border &amp; Shadow
                      </span>
                      {hasAnyEffect && (
                        <button
                          type="button"
                          data-testid="image-reset-effects-btn"
                          onClick={() =>
                            updateObject(
                              singleObj.id,
                              {
                                backgroundColor: 'transparent',
                                frameStyle: 'none',
                                backgroundSecondaryColor: undefined,
                                backgroundOpacity: 1,
                                framePadding: undefined,
                                borderWidth: 0,
                                borderColor: undefined,
                                borderStyle: 'solid',
                                cornerRadius: undefined,
                                shadowPreset: 'none',
                                shadowColor: undefined,
                                shadowBlur: undefined,
                                shadowOpacity: undefined,
                              },
                              { recordHistory: true }
                            )
                          }
                          className="text-[10px] font-medium text-rose-500 hover:underline"
                        >
                          Reset Efek
                        </button>
                      )}
                    </div>

                    {/* Frame / Highlight Backdrop Swatches + Color Picker */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {IMAGE_FRAME_SWATCHES.map((swatch) => {
                        const isActive =
                          swatch.value === 'transparent'
                            ? !hasActiveFrame
                            : hasActiveFrame &&
                              activeImgBgColor.toLowerCase() ===
                                swatch.value.toLowerCase();
                        return (
                          <button
                            key={swatch.label}
                            type="button"
                            title={swatch.label}
                            aria-label={`Image frame ${swatch.label}`}
                            data-testid={`image-bg-swatch-${swatch.label.toLowerCase()}`}
                            onClick={() => {
                              if (swatch.value === 'transparent') {
                                updateObject(
                                  singleObj.id,
                                  {
                                    backgroundColor: 'transparent',
                                    frameStyle: 'none',
                                  },
                                  { recordHistory: true }
                                );
                              } else {
                                updateObject(
                                  singleObj.id,
                                  {
                                    backgroundColor: swatch.value,
                                    frameStyle:
                                      activeFrameStyle === 'none'
                                        ? 'solid'
                                        : activeFrameStyle,
                                  },
                                  { recordHistory: true }
                                );
                              }
                            }}
                            className={`h-5 w-5 rounded-md border ${
                              isActive
                                ? 'scale-110 ring-2 ring-indigo-500'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            style={{
                              backgroundColor:
                                swatch.value === 'transparent'
                                  ? '#ffffff'
                                  : swatch.value,
                              backgroundImage:
                                swatch.value === 'transparent'
                                  ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                                  : undefined,
                            }}
                          />
                        );
                      })}
                      <input
                        type="color"
                        aria-label="Custom image frame color"
                        data-testid="image-bg-color-picker"
                        value={activeImgBgColor}
                        onChange={(e) =>
                          updateObject(singleObj.id, {
                            backgroundColor: e.target.value,
                            frameStyle:
                              activeFrameStyle === 'none'
                                ? 'solid'
                                : activeFrameStyle,
                          })
                        }
                        className="h-5 w-6 cursor-pointer rounded border border-slate-300 bg-transparent"
                      />
                    </div>

                    {/* Rainbow Hue Slider ("Geser Warna") + Lightness + BG Opacity */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Geser Warna Frame (Hue)
                        </span>
                        <span className="font-mono-num font-semibold text-slate-700 uppercase dark:text-slate-200">
                          {hasActiveFrame ? activeImgBgColor : 'None'}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Image frame hue slider"
                        data-testid="image-bg-hue-slider"
                        min={0}
                        max={360}
                        step={1}
                        value={imgBgHsl.h}
                        onChange={(e) => {
                          const nextHex = hslToHex(
                            Number(e.target.value),
                            Math.max(55, imgBgHsl.s || 85),
                            Math.min(88, Math.max(30, imgBgHsl.l || 78))
                          );
                          updateObject(singleObj.id, {
                            backgroundColor: nextHex,
                            frameStyle:
                              activeFrameStyle === 'none'
                                ? 'solid'
                                : activeFrameStyle,
                          });
                        }}
                        style={{
                          background:
                            'linear-gradient(to right, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                        }}
                        className="h-2 w-full cursor-pointer appearance-none rounded-full"
                      />
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] text-slate-500">
                            Pastel ↔ Terang
                          </span>
                          <input
                            type="range"
                            aria-label="Image frame lightness"
                            min={22}
                            max={96}
                            step={2}
                            value={imgBgHsl.l}
                            onChange={(e) => {
                              const nextHex = hslToHex(
                                imgBgHsl.h,
                                Math.max(50, imgBgHsl.s || 80),
                                Number(e.target.value)
                              );
                              updateObject(singleObj.id, {
                                backgroundColor: nextHex,
                                frameStyle:
                                  activeFrameStyle === 'none'
                                    ? 'solid'
                                    : activeFrameStyle,
                              });
                            }}
                            className="h-1.5 w-full accent-indigo-600"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] text-slate-500">
                            BG Opacity ({Math.round(imgBgOpacity * 100)}%)
                          </span>
                          <input
                            type="range"
                            aria-label="Image frame opacity"
                            min={10}
                            max={100}
                            step={5}
                            value={Math.round(imgBgOpacity * 100)}
                            onChange={(e) =>
                              updateObject(singleObj.id, {
                                backgroundOpacity: Number(e.target.value) / 100,
                              })
                            }
                            className="h-1.5 w-full accent-indigo-600"
                          />
                        </label>
                      </div>
                    </div>

                    {/* 8 Frame Backdrop Styles */}
                    <div>
                      <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Style Frame
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {IMAGE_FRAME_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            data-testid={`image-frame-style-${st.id}`}
                            onClick={() => {
                              if (st.id === 'none') {
                                updateObject(
                                  singleObj.id,
                                  {
                                    frameStyle: 'none',
                                    backgroundColor: 'transparent',
                                  },
                                  { recordHistory: true }
                                );
                                return;
                              }
                              const ensuredColor =
                                singleObj.backgroundColor &&
                                singleObj.backgroundColor !== 'transparent'
                                  ? singleObj.backgroundColor
                                  : st.id === 'polaroid' || st.id === 'sticker'
                                    ? '#ffffff'
                                    : '#e0e7ff';
                              updateObject(
                                singleObj.id,
                                {
                                  frameStyle: st.id,
                                  backgroundColor: ensuredColor,
                                  ...(st.id === 'gradient' &&
                                  !singleObj.backgroundSecondaryColor
                                    ? {
                                        backgroundSecondaryColor:
                                          deriveGradientCompanionColor(
                                            ensuredColor
                                          ),
                                      }
                                    : {}),
                                },
                                { recordHistory: true }
                              );
                            }}
                            className={`rounded-md border px-1 py-1 text-[10px] font-semibold transition-colors ${
                              activeFrameStyle === st.id
                                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Secondary Gradient Color + Frame Padding when active */}
                    {hasActiveFrame && (
                      <div className="space-y-1.5">
                        {activeFrameStyle === 'gradient' && (
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-slate-500">
                              Warna Gradasi ke-2
                            </span>
                            <input
                              type="color"
                              aria-label="Image gradient secondary color"
                              value={
                                singleObj.backgroundSecondaryColor ||
                                deriveGradientCompanionColor(activeImgBgColor)
                              }
                              onChange={(e) =>
                                updateObject(singleObj.id, {
                                  backgroundSecondaryColor: e.target.value,
                                })
                              }
                              className="h-5 w-8 cursor-pointer rounded border border-slate-300 bg-transparent"
                            />
                          </div>
                        )}
                        <label className="block">
                          <div className="mb-0.5 flex justify-between text-[10px] text-slate-500">
                            <span>Jarak Bingkai (Padding)</span>
                            <span className="font-mono-num">
                              {imgFramePadding} px
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="Image frame padding"
                            data-testid="image-frame-padding-slider"
                            min={0}
                            max={28}
                            step={2}
                            value={imgFramePadding}
                            onChange={(e) =>
                              updateObject(singleObj.id, {
                                framePadding: Number(e.target.value),
                              })
                            }
                            className="h-1.5 w-full accent-indigo-600"
                          />
                        </label>
                      </div>
                    )}

                    {/* Shared Border / Stroke, Corner Radius & Shadow / Glow */}
                    <SurfaceEffectsSection
                      testIdPrefix="image"
                      values={singleObj}
                      accentColor={activeImgBgColor}
                      maxRadius={Math.min(singleObj.width, singleObj.height) / 2}
                      onChange={(patch) =>
                        updateObject(singleObj.id, patch, { recordHistory: true })
                      }
                    />
                  </div>
                </section>
              );
            })()}

            {/* Frame Inspector */}
            {singleObj?.type === 'frame' && (
              <section className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Frame Settings
                </span>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-500">Frame title</span>
                  <input
                    type="text"
                    aria-label="Frame title"
                    disabled={singleObj.locked}
                    value={singleObj.title}
                    onChange={(e) =>
                      updateObject(singleObj.id, { title: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
                <div>
                  <span className="mb-1 block text-[10px] text-slate-500">
                    Surface &amp; Border
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {FRAME_FILL_PALETTE.map((swatch) => (
                      <button
                        key={swatch.name}
                        type="button"
                        disabled={singleObj.locked}
                        title={swatch.name}
                        aria-label={`Frame color ${swatch.name}`}
                        onClick={() =>
                          updateObject(singleObj.id, {
                            fill: swatch.fill,
                            stroke: swatch.stroke,
                          })
                        }
                        className={`h-6 w-6 rounded-lg border-2 transition-transform ${
                          singleObj.fill === swatch.fill
                            ? 'scale-110 ring-2 ring-indigo-500'
                            : 'hover:scale-105'
                        }`}
                        style={{
                          backgroundColor: swatch.fill,
                          borderColor: swatch.stroke,
                        }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <span className="mb-1 block text-[10px] text-slate-500">
                    Ratio Presets
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {FRAME_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={singleObj.locked}
                        onClick={() =>
                          updateObject(singleObj.id, {
                            width: preset.width,
                            height: preset.height,
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    fitToContent({
                      minX: singleObj.x,
                      minY: singleObj.y - 32,
                      maxX: singleObj.x + singleObj.width,
                      maxY: singleObj.y + singleObj.height,
                    })
                  }
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  Zoom to Frame
                </button>
              </section>
            )}

            {/* Interactive Format Inspector */}
            {singleObj && isInteractiveFormatObject(singleObj) && (
              <section className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Format Settings
                </span>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-500">
                    Title
                  </span>
                  <input
                    type="text"
                    aria-label="Format title"
                    disabled={singleObj.locked}
                    value={singleObj.title}
                    onChange={(e) =>
                      updateObject(singleObj.id, { title: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>

                {singleObj.type === 'matrix' && (
                  <label className="block">
                    <span className="mb-1 block text-[10px] text-slate-500">
                      Matrix Template
                    </span>
                    <select
                      aria-label="Inspector matrix preset"
                      disabled={singleObj.locked}
                      value={singleObj.preset}
                      onChange={(e) => {
                        const preset = e.target.value as MatrixPreset;
                        const cfg = MATRIX_PRESET_CONFIGS[preset];
                        updateObject(singleObj.id, {
                          preset,
                          title: cfg.title,
                          rows: [...cfg.rows],
                          cols: [...cfg.cols],
                          quadrantColors: [...cfg.quadrantColors],
                          cellNotes: structuredClone(cfg.defaultNotes),
                        });
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {(Object.keys(MATRIX_PRESET_CONFIGS) as MatrixPreset[]).map(
                        (preset) => (
                          <option key={preset} value={preset}>
                            {MATRIX_PRESET_CONFIGS[preset].label}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                )}

                {singleObj.type === 'prototype' && (
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                    {(['mobile', 'desktop'] as const).map((device) => (
                      <button
                        key={device}
                        type="button"
                        disabled={singleObj.locked}
                        onClick={() =>
                          updateObject(singleObj.id, {
                            device,
                            width: device === 'mobile' ? 360 : 620,
                            height: device === 'mobile' ? 560 : 460,
                          })
                        }
                        className={`rounded-md py-1 text-[11px] font-medium capitalize ${
                          singleObj.device === device
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {device}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    fitToContent({
                      minX: singleObj.x,
                      minY: singleObj.y,
                      maxX: singleObj.x + singleObj.width,
                      maxY: singleObj.y + singleObj.height,
                    })
                  }
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  Zoom to Format
                </button>
              </section>
            )}

            {/* Multi-Select Alignment */}
            {selectedObjects.length >= 2 && (
              <section className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Align Selection
                </span>
                <div className="grid grid-cols-6 gap-1">
                  {(
                    [
                      { a: 'left', label: 'Align left', icon: AlignStartVertical },
                      { a: 'centerX', label: 'Align center X', icon: AlignCenterVertical },
                      { a: 'right', label: 'Align right', icon: AlignEndVertical },
                      { a: 'top', label: 'Align top', icon: AlignStartHorizontal },
                      { a: 'centerY', label: 'Align center Y', icon: AlignCenterHorizontal },
                      { a: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
                    ] as const
                  ).map(({ a, label, icon: Icon }) => (
                    <button
                      key={a}
                      type="button"
                      title={label}
                      aria-label={label}
                      onClick={() => alignSelection(a)}
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Layer Ordering */}
            <section className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Layers className="h-3.5 w-3.5 text-slate-400" />
                Layer Order
              </span>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { act: 'front', label: 'Bring to front', icon: ArrowUpToLine },
                    { act: 'forward', label: 'Bring forward', icon: ArrowUp },
                    { act: 'backward', label: 'Send backward', icon: ArrowDown },
                    { act: 'back', label: 'Send to back', icon: ArrowDownToLine },
                  ] as const
                ).map(({ act, label, icon: Icon }) => (
                  <button
                    key={act}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => reorderLayer(selectedIds, act)}
                    className="inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Active Tool Context */}
            <section className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Active tool
                </span>
                <kbd className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {activeToolDef?.shortcut ?? 'V'}
                </kbd>
              </div>
              <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">
                {activeToolDef?.label ?? 'Select'}
              </p>
              <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                {activeToolDef?.description}
              </p>
            </section>

            {/* Viewport & Camera Navigation */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <Compass className="h-3.5 w-3.5 text-slate-400" />
                  Viewport &amp; Camera
                </span>
                <button
                  type="button"
                  onClick={handleFitBoard}
                  className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Fit view
                </button>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Zoom level</span>
                  <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                    {formatZoomPercent(viewport.scale)}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Zoom level slider"
                  min={10}
                  max={400}
                  step={5}
                  value={Math.min(400, Math.max(10, Math.round(viewport.scale * 100)))}
                  onChange={(e) => zoomToPreset(Number(e.target.value) / 100)}
                  className="h-1.5 w-full cursor-pointer accent-indigo-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Center X
                  </span>
                  <input
                    type="number"
                    value={Math.round(centerWorld.x)}
                    onChange={(e) => {
                      const nextX = Number(e.target.value);
                      if (Number.isFinite(nextX)) {
                        centerOnWorldPoint({ x: nextX, y: centerWorld.y });
                      }
                    }}
                    className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Center Y
                  </span>
                  <input
                    type="number"
                    value={Math.round(centerWorld.y)}
                    onChange={(e) => {
                      const nextY = Number(e.target.value);
                      if (Number.isFinite(nextY)) {
                        centerOnWorldPoint({ x: centerWorld.x, y: nextY });
                      }
                    }}
                    className="font-mono-num w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/70">
                <span className="text-slate-500 dark:text-slate-400">Cursor world</span>
                <span className="font-mono-num font-medium text-slate-700 dark:text-slate-200">
                  {Math.round(snappedCursor.x)}, {Math.round(snappedCursor.y)}
                </span>
              </div>

              <div>
                <span className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Wheel / Trackpad Input
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'zoom', label: 'Zoom' },
                      { id: 'pan', label: 'Pan' },
                    ] as { id: WheelMode; label: string }[]
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updateSettings({ wheelMode: mode.id })}
                      className={`rounded-md py-1 text-[11px] font-medium transition-colors ${
                        settings.wheelMode === mode.id
                          ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <div className="h-px bg-slate-100 dark:bg-slate-800" />

            {/* Grid & Surface Settings */}
            <section className="space-y-2.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Grid2x2 className="h-3.5 w-3.5 text-slate-400" />
                Grid &amp; Canvas Surface
              </span>

              <div className="grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(
                  [
                    { id: 'dots', label: 'Dots' },
                    { id: 'lines', label: 'Lines' },
                    { id: 'isometric', label: 'Iso' },
                    { id: 'cross', label: 'Cross' },
                    { id: 'none', label: 'None' },
                  ] as { id: GridStyle; label: string }[]
                ).map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => updateSettings({ gridStyle: style.id })}
                    className={`rounded-md py-1 text-[10px] font-medium transition-colors ${
                      settings.gridStyle === style.id
                        ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {style.label}
                  </button>
                ))}
              </div>

              {/* Custom Background Studio Launcher */}
              {onOpenBackgroundStudio && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                        <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                        Custom Background
                      </span>
                      <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {settings.customBackground?.kind === 'image'
                          ? `Foto · ${settings.customBackground.fitMode}`
                          : settings.customBackground?.kind === 'preset'
                            ? `Tema · ${settings.customBackground.presetId}`
                            : settings.customBackground?.kind === 'solid'
                              ? `Warna · ${settings.customBackground.color}`
                              : 'Upload foto / tema / tekstur'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenBackgroundStudio}
                      data-testid="panel-open-bg-studio-btn"
                      className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      Atur
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Grid spacing
                </span>
                <select
                  aria-label="Grid spacing"
                  value={settings.gridSize}
                  onChange={(e) => updateSettings({ gridSize: Number(e.target.value) })}
                  className="font-mono-num rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value={16}>16 px</option>
                  <option value={24}>24 px</option>
                  <option value={32}>32 px</option>
                  <option value={48}>48 px</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Snap to grid
                </span>
                <input
                  type="checkbox"
                  checked={settings.snapToGrid}
                  onChange={(e) => updateSettings({ snapToGrid: e.target.checked })}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Origin axes (0, 0)
                </span>
                <input
                  type="checkbox"
                  checked={settings.showOriginGuides}
                  onChange={(e) =>
                    updateSettings({ showOriginGuides: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>

              <div>
                <span className="mb-1.5 block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Canvas tint
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'default', label: 'Neutral', swatch: '#f8fafc' },
                      { id: 'warm', label: 'Warm', swatch: '#faf8f4' },
                      { id: 'blueprint', label: 'Blueprint', swatch: '#e0f2fe' },
                    ] as const
                  ).map((surface) => (
                    <button
                      key={surface.id}
                      type="button"
                      onClick={() => updateSettings({ canvasSurface: surface.id })}
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                        settings.canvasSurface === surface.id
                          ? 'border-indigo-500 bg-indigo-50/70 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: surface.swatch }}
                      />
                      <span>{surface.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <div className="h-px bg-slate-100 dark:bg-slate-800" />

            {/* Saved User Settings & Workspace Profiles */}
            <section
              aria-label="Saved settings and profiles"
              className="space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  <Save className="h-3.5 w-3.5 text-indigo-500" />
                  Simpan Settingan Saya
                </span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllDefaults();
                    pushToast({
                      title: 'Semua settingan dikembalikan ke default awal',
                      variant: 'info',
                    });
                  }}
                  className="text-[10px] font-medium text-slate-400 hover:text-rose-500"
                >
                  Reset
                </button>
              </div>

              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  Ingat settingan terakhir otomatis
                </span>
                <input
                  type="checkbox"
                  aria-label="Auto remember last settings"
                  data-testid="auto-remember-settings-toggle"
                  checked={autoRemember}
                  onChange={(e) => setAutoRemember(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>

              <button
                type="button"
                data-testid="save-all-settings-btn"
                onClick={() => {
                  saveCurrentAsDefault();
                  pushToast({
                    title:
                      'Semua settingan (Teks, Pen, Grid, Tema & Background) tersimpan!',
                    variant: 'success',
                  });
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Save className="h-3.5 w-3.5" />
                Simpan Semua Settingan Sekarang
              </button>

              <div className="space-y-1.5 pt-1">
                <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Simpan sebagai Profil Cepat (opsional)
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    aria-label="Workspace profile name"
                    data-testid="workspace-profile-input"
                    placeholder="mis. Mode Catatan / Presentasi"
                    value={profileNameDraft}
                    onChange={(e) => setProfileNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && profileNameDraft.trim()) {
                        const p = saveWorkspaceProfile(profileNameDraft);
                        setProfileNameDraft('');
                        pushToast({
                          title: `Profil "${p.name}" tersimpan`,
                          variant: 'success',
                        });
                      }
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    data-testid="save-workspace-profile-btn"
                    onClick={() => {
                      const p = saveWorkspaceProfile(profileNameDraft);
                      setProfileNameDraft('');
                      pushToast({
                        title: `Profil "${p.name}" tersimpan`,
                        variant: 'success',
                      });
                    }}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    + Profil
                  </button>
                </div>

                {savedProfiles.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {savedProfiles.map((prof) => (
                      <div
                        key={prof.id}
                        className="flex items-center justify-between gap-1 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2 py-1 dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <button
                          type="button"
                          data-testid={`apply-profile-${prof.id}`}
                          onClick={() => {
                            applyWorkspaceProfile(prof.id);
                            pushToast({
                              title: `Profil "${prof.name}" diterapkan`,
                              variant: 'success',
                            });
                          }}
                          className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-slate-700 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-300"
                        >
                          {prof.name}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete profile ${prof.name}`}
                          onClick={() => deleteWorkspaceProfile(prof.id)}
                          className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
