import type { AiProviderMode } from './ai';

/**
 * Whiteboard domain object contracts shared between frontend canvas engine (Phase 2+)
 * and backend persistence / Yjs CRDT synchronization (Phases 3–4).
 */

export type ShapeKind =
  | 'rectangle'
  | 'rounded-rectangle'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'polygon'
  | 'line'
  | 'arrow';

export type ConnectorKind =
  | 'straight'
  | 'elbow'
  | 'rounded-elbow'
  | 'curved'
  | 'double';
export type ArrowheadKind =
  | 'none'
  | 'arrow'
  | 'filled-arrow'
  | 'stealth'
  | 'dot'
  | 'hollow-dot'
  | 'diamond'
  | 'hollow-diamond'
  | 'bar'
  | 'crows-foot';
export type ConnectorLineStyle =
  | 'solid'
  | 'dashed'
  | 'dotted'
  | 'dash-dot'
  | 'custom';
export type ConnectorLabelStyle = 'pill' | 'solid' | 'plain';
export type TextAlign = 'left' | 'center' | 'right';
export type FreehandToolMode =
  | 'pen'
  | 'highlighter'
  | 'calligraphy'
  | 'marker'
  | 'neon'
  | 'dashed';
export type FreehandActiveMode = FreehandToolMode | 'laser' | 'eraser';
export type AnchorSide = 'auto' | 'top' | 'right' | 'bottom' | 'left' | 'center';

export type BoardObjectType =
  | 'sticky'
  | 'text'
  | 'shape'
  | 'connector'
  | 'freehand'
  | 'image'
  | 'frame'
  | 'doc'
  | 'table'
  | 'kanban'
  | 'timeline'
  | 'matrix'
  | 'prototype'
  | 'engage'
  | 'talktrack'
  | 'flow_node'
  | 'browser'
  | 'video'
  | 'desktop_app';

export type RecordStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type RecordPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface StructuredRecord {
  id: string;
  title: string;
  status: RecordStatus;
  assignee: string;
  priority: RecordPriority;
  startDay: number;
  durationDays: number;
  dueDate: string;
  tags: string[];
  notes?: string;
}

export type MatrixPreset = 'impact-effort' | 'swot' | 'eisenhower' | 'grid-3x3';

export type PrototypeDevice = 'mobile' | 'desktop';
export type PrototypeElementKind =
  | 'navbar'
  | 'hero'
  | 'card'
  | 'input'
  | 'button'
  | 'text'
  | 'image-placeholder';

export interface PrototypeElement {
  id: string;
  kind: PrototypeElementKind;
  label: string;
  sublabel?: string;
  variant?: 'primary' | 'secondary' | 'outline';
  targetScreenId?: string | null;
}

export interface PrototypeScreen {
  id: string;
  name: string;
  background: string;
  elements: PrototypeElement[];
}

export type EngageActivityKind = 'poll' | 'spinner' | 'quiz';

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  choices: string[];
  correctIndex: number;
}

export interface TalktrackChapter {
  id: string;
  label: string;
  timestampSec: number;
  viewport: { x: number; y: number; scale: number };
}

export type FlowOutputFormat =
  | 'doc'
  | 'table'
  | 'kanban'
  | 'timeline'
  | 'matrix'
  | 'prototype'
  | 'stickies'
  | 'flowchart'
  | 'mindmap'
  | 'summary';

export type FlowRunStatus = 'idle' | 'running' | 'completed' | 'error';

export interface BaseBoardObject {
  id: string;
  type: BoardObjectType;
  /** Optional custom name displayed in the Figma-style Layers Panel */
  layerName?: string;
  /** Hides the object from canvas & export without deleting it (togglable in Layers Panel) */
  hidden?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  locked: boolean;
  /** Locks Width/Height aspect ratio during canvas resize & inspector edits (defaults true for images/stickers/GIFs) */
  lockAspectRatio?: boolean;
  groupId: string | null;
  frameId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StickyNoteStyle =
  | 'classic'
  | 'paper'
  | 'taped'
  | 'lined'
  | 'gradient'
  | 'glass'
  | 'neon';

export type StickyNoteShape = 'square' | 'wide' | 'tall' | 'rounded';

export interface StickyNoteObject extends BaseBoardObject {
  type: 'sticky';
  text: string;
  fill: string;
  textColor: string;
  fontSize: number;
  textAlign: TextAlign;
  /** Optional rich card visual theme */
  stickyStyle?: StickyNoteStyle;
  /** Optional card aspect / silhouette preset */
  stickyShape?: StickyNoteShape;
  /** Optional custom font family (supports all 17 typography fonts) */
  fontFamily?: string;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  /** Optional top priority/category badge pill (e.g. "💡 Ide", "🔥 Penting") */
  headerBadge?: string;
  /** Optional footer hashtags (e.g. ["ui", "sprint"]) */
  tags?: string[];
  /** Optional emoji reaction counters rendered on the sticky note */
  reactions?: Record<string, number>;
  /** Optional author attribution footer */
  authorName?: string;
  showAuthor?: boolean;
}

export type BorderLineStyle = 'solid' | 'dashed' | 'dotted';

export type ObjectShadowPreset = 'none' | 'soft' | 'lifted' | 'hard' | 'glow';

export type ImageFrameStyle =
  | 'none'
  | 'solid'
  | 'pill'
  | 'outline'
  | 'polaroid'
  | 'gradient'
  | 'glass'
  | 'sticker';

export interface SurfaceDecorationProps {
  /** Optional custom border / stroke color */
  borderColor?: string;
  /** Border thickness in px (0 = off) */
  borderWidth?: number;
  /** Border line pattern */
  borderStyle?: BorderLineStyle;
  /** Custom corner radius in px */
  cornerRadius?: number;
  /** Drop shadow or neon glow preset */
  shadowPreset?: ObjectShadowPreset;
  /** Custom shadow or glow color */
  shadowColor?: string;
  /** Custom shadow blur radius in px */
  shadowBlur?: number;
  /** Custom shadow opacity (0..1) */
  shadowOpacity?: number;
}

export type TextBackgroundStyle =
  | 'solid'
  | 'pill'
  | 'outline'
  | 'accent-bar'
  | 'marker'
  | 'gradient'
  | 'glass'
  | 'sticker'
  | 'image';

export interface TextObject extends BaseBoardObject, SurfaceDecorationProps {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline' | 'line-through';
  backgroundColor?: string;
  backgroundStyle?: TextBackgroundStyle;
  backgroundSecondaryColor?: string;
  backgroundOpacity?: number;
  backgroundImageSrc?: string;
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: 'none' | 'uppercase' | 'lowercase';
  /** When true (default for new text boxes), width hugs text smoothly up to wrap limit like Miro/Figma */
  autoWidth?: boolean;
  textColor: string;
  textAlign: TextAlign;
}

export interface ShapeObject extends BaseBoardObject {
  type: 'shape';
  shapeKind: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius?: number;
  sides?: number;
  text?: string;
  textColor?: string;
  fontSize?: number;
  textAlign?: TextAlign;
}

export interface ConnectorEndpoint {
  objectId: string | null;
  anchor: AnchorSide;
  x: number;
  y: number;
}

export interface ConnectorObject extends BaseBoardObject {
  type: 'connector';
  connectorKind: ConnectorKind;
  start: ConnectorEndpoint;
  end: ConnectorEndpoint;
  stroke: string;
  strokeWidth: number;
  startArrow: ArrowheadKind;
  endArrow: ArrowheadKind;
  label?: string;
  lineStyle?: ConnectorLineStyle;
  /** Custom dash sequence (e.g. [14, 6, 3, 6]) when lineStyle === 'custom' */
  customDash?: number[];
  /** Animated marching-ants flow along the connector direction */
  animatedFlow?: boolean;
  /** User-draggable custom bend control point in world space */
  controlPoint?: { x: number; y: number } | null;
  /** Curve tension / rounded-corner radius multiplier (0.25..2.0) */
  curveStrength?: number;
  /** Arrowhead scale multiplier (0.6..2.2, default 1) */
  headScale?: number;
  /** Optional custom SVG path `d` for start arrowhead (tip at 0,0 pointing +X) */
  customStartSvgPath?: string;
  /** Optional custom SVG path `d` for end arrowhead (tip at 0,0 pointing +X) */
  customEndSvgPath?: string;
  /** Badge visual style for midpoint label */
  labelStyle?: ConnectorLabelStyle;
  /** Gap between parallel lines when connectorKind === 'double' */
  doubleGap?: number;
  /** Name of the saved custom template used (if any) */
  templateName?: string;
}

export interface FreehandObject extends BaseBoardObject {
  type: 'freehand';
  mode: FreehandToolMode;
  points: number[];
  stroke: string;
  strokeWidth: number;
  /** Optional dash pattern for solid/dashed/dotted strokes */
  strokeStyle?: BorderLineStyle;
  /** Velocity/pressure-sensitive organic width taper */
  tapered?: boolean;
  /** Precomputed variable-width closed ribbon polygon for calligraphy / tapered brushes */
  outlinePoints?: number[];
  /** Optional crisp arrowhead at the tip of the freehand stroke */
  endArrow?: boolean;
  /** Optional neon outer glow color when mode === 'neon' */
  glowColor?: string;
}

export type ImageCropShape =
  | 'rect'
  | 'rounded'
  | 'circle'
  | 'diamond'
  | 'hexagon';

export interface ImageObject extends BaseBoardObject, SurfaceDecorationProps {
  type: 'image';
  assetId: string;
  src: string;
  alt: string;
  naturalWidth: number;
  naturalHeight: number;
  crop?: { x: number; y: number; width: number; height: number };
  /** Optional non-destructive geometric mask shape applied to the cropped image */
  cropShape?: ImageCropShape;
  /** Optional horizontal mirror flip */
  flipX?: boolean;
  /** Optional vertical mirror flip */
  flipY?: boolean;
  /** Renders live animated GIF/SVG overlay synced with Konva selection/transform */
  isAnimated?: boolean;
  /** Optional classification tag for stickers, emojis, GIFs, and custom stickers */
  stickerKind?: 'sticker' | 'emoji' | 'gif' | 'custom-sticker';
  /** Optional highlight / frame backdrop color behind the image */
  backgroundColor?: string;
  /** Optional frame backdrop style */
  frameStyle?: ImageFrameStyle;
  /** Secondary color when frameStyle === 'gradient' */
  backgroundSecondaryColor?: string;
  /** Opacity of the highlight frame backdrop (0.1..1) */
  backgroundOpacity?: number;
  /** Inner frame padding in px (0..32) */
  framePadding?: number;
}

export interface FrameObject extends BaseBoardObject {
  type: 'frame';
  title: string;
  fill: string;
  stroke: string;
}

export interface DocObject extends BaseBoardObject {
  type: 'doc';
  title: string;
  content: string;
  accentColor: string;
}

export interface TableObject extends BaseBoardObject {
  type: 'table';
  title: string;
  datasetId: string;
  records: StructuredRecord[];
}

export interface KanbanObject extends BaseBoardObject {
  type: 'kanban';
  title: string;
  datasetId: string;
  records: StructuredRecord[];
}

export interface TimelineObject extends BaseBoardObject {
  type: 'timeline';
  title: string;
  datasetId: string;
  horizonDays: number;
  records: StructuredRecord[];
}

export interface MatrixObject extends BaseBoardObject {
  type: 'matrix';
  title: string;
  preset: MatrixPreset;
  rows: string[];
  cols: string[];
  quadrantColors: string[];
  /** Optional quick notes stored directly inside each cell key (`${rowIdx}-${colIdx}`) */
  cellNotes: Record<string, string[]>;
}

export interface PrototypeObject extends BaseBoardObject {
  type: 'prototype';
  title: string;
  device: PrototypeDevice;
  screens: PrototypeScreen[];
  activeScreenId: string;
}

export interface EngageActivityObject extends BaseBoardObject {
  type: 'engage';
  title: string;
  activityKind: EngageActivityKind;
  poll: {
    question: string;
    options: PollOption[];
    isClosed: boolean;
    allowMultiple: boolean;
  };
  spinner: {
    items: string[];
    lastWinner: string | null;
    spinCount: number;
    currentAngle: number;
  };
  quiz: {
    questions: QuizQuestion[];
    currentQuestionIndex: number;
    revealed: boolean;
    /** Map of questionId -> { [participantId]: selectedChoiceIndex } */
    responses: Record<string, Record<string, number>>;
  };
}

export interface TalktrackObject extends BaseBoardObject {
  type: 'talktrack';
  title: string;
  description: string;
  authorName: string;
  audioAssetUrl: string | null;
  durationSec: number;
  chapters: TalktrackChapter[];
}

export interface FlowNodeObject extends BaseBoardObject {
  type: 'flow_node';
  title: string;
  prompt: string;
  outputFormat: FlowOutputFormat;
  providerMode: AiProviderMode;
  status: FlowRunStatus;
  lastRunAt: string | null;
  lastSummary: string | null;
  lastOutputIds: string[];
}

export type BrowserViewMode = 'media' | 'live' | 'mirror' | 'web' | 'extract';
export type BrowserChromeVariant = 'smart' | 'native';
export type BrowserDockSide = 'left' | 'right';
export type BrowserDeviceMode = 'desktop' | 'mobile';

export interface BrowserBookmark {
  label: string;
  url: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  faviconUrl?: string;
}

export interface BrowserObject extends BaseBoardObject {
  type: 'browser';
  title: string;
  url: string;
  viewMode: BrowserViewMode;
  /** 'native' uses a clean Chrome-like multi-tab layout without Smart Browser mode switcher tabs */
  chromeVariant?: BrowserChromeVariant;
  /** Persisted multi-tab list saved automatically per board */
  tabs?: BrowserTab[];
  activeTabId?: string;
  /** Pinned/docked viewport sidebar edge (stays 100% sharp independent of canvas zoom) */
  dockSide?: BrowserDockSide | null;
  /** Width in screen pixels when pinned/docked to left or right edge */
  dockWidth?: number;
  /** Responsive viewport emulation mode inside the native browser */
  deviceMode?: BrowserDeviceMode;
  /** Independent webpage zoom factor (0.5 .. 2.0, default 1) */
  pageZoom?: number;
  /** Built-in lightweight ad/tracker blocker preference */
  adBlockEnabled?: boolean;
  searchQuery?: string;
  history?: string[];
  historyIndex?: number;
  bookmarks?: BrowserBookmark[];
}

export type VideoSourceKind = 'file' | 'url' | 'youtube' | 'vimeo';

export interface VideoTimestampMark {
  id: string;
  timeSec: number;
  label: string;
}

export interface VideoObject extends BaseBoardObject {
  type: 'video';
  title: string;
  src: string;
  sourceKind: VideoSourceKind;
  posterUrl?: string;
  loop?: boolean;
  muted?: boolean;
  playbackRate?: number;
  bookmarks?: VideoTimestampMark[];
}

export type DesktopAppDisplayMode = 'live' | 'native';

export interface DesktopAppObject extends BaseBoardObject {
  type: 'desktop_app';
  title: string;
  /** Last bound Windows process name (e.g. "notepad", "Code", "Photoshop") */
  processName?: string;
  /** Last bound window title */
  windowTitle?: string;
  /** Optional local .exe / .lnk executable path or quick command for 1-click re-launch */
  executablePath?: string;
  /** 'live' (60 FPS mirror) or 'native' (synced Win32 window overlay) */
  displayMode: DesktopAppDisplayMode;
  /** Optional pinned/docked viewport sidebar edge (stays 100% sharp independent of canvas zoom) */
  dockSide?: BrowserDockSide | null;
  /** Width in screen pixels when pinned/docked to left or right edge */
  dockWidth?: number;
}

export type InteractiveFormatObject =
  | DocObject
  | TableObject
  | KanbanObject
  | TimelineObject
  | MatrixObject
  | PrototypeObject
  | EngageActivityObject
  | TalktrackObject
  | FlowNodeObject
  | BrowserObject
  | VideoObject
  | DesktopAppObject;

export type DatasetFormatObject = TableObject | KanbanObject | TimelineObject;

export type BoardObject =
  | StickyNoteObject
  | TextObject
  | ShapeObject
  | ConnectorObject
  | FreehandObject
  | ImageObject
  | FrameObject
  | InteractiveFormatObject;

export function isInteractiveFormatObject(
  obj: BoardObject
): obj is InteractiveFormatObject {
  return (
    obj.type === 'doc' ||
    obj.type === 'table' ||
    obj.type === 'kanban' ||
    obj.type === 'timeline' ||
    obj.type === 'matrix' ||
    obj.type === 'prototype' ||
    obj.type === 'engage' ||
    obj.type === 'talktrack' ||
    obj.type === 'flow_node' ||
    obj.type === 'browser' ||
    obj.type === 'video' ||
    obj.type === 'desktop_app'
  );
}

export function isDatasetFormatObject(
  obj: BoardObject
): obj is DatasetFormatObject {
  return (
    obj.type === 'table' ||
    obj.type === 'kanban' ||
    obj.type === 'timeline'
  );
}

export interface BoardDocument {
  boardId: string;
  schemaVersion: 1;
  objects: Record<string, BoardObject>;
  updatedAt: string;
}
