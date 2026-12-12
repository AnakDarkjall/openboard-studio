export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ViewportState {
  /** Screen-space X offset of world origin (0, 0) */
  x: number;
  /** Screen-space Y offset of world origin (0, 0) */
  y: number;
  /** Zoom scale factor (1 = 100%) */
  scale: number;
}

export type ToolType =
  | 'select'
  | 'hand'
  | 'sticky'
  | 'text'
  | 'shape'
  | 'connector'
  | 'freehand'
  | 'image'
  | 'frame'
  | 'comment';

export type GridStyle = 'dots' | 'lines' | 'isometric' | 'cross' | 'none';

export type WheelMode = 'auto' | 'zoom' | 'pan';

export type CanvasBackgroundKind = 'surface' | 'solid' | 'gradient' | 'preset' | 'image';
export type BackgroundFitMode =
  | 'smart-cover'
  | 'ambient-contain'
  | 'soft-frame'
  | 'mirror-tile';
export type BackgroundFocalPoint = 'top' | 'center' | 'bottom';
export type BackgroundVeilMode = 'auto' | 'light' | 'dark' | 'none';

export interface CanvasBackgroundImageMeta {
  name: string;
  originalWidth: number;
  originalHeight: number;
  dominantColor: string;
  avgLuminance: number;
  busynessScore: number;
  orientation: 'landscape' | 'portrait' | 'square';
  warnings: string[];
}

export interface CanvasBackgroundConfig {
  kind: CanvasBackgroundKind;
  /** Hex color for solid backgrounds or extracted ambient tone */
  color?: string;
  /** CSS background-image gradient or texture data URI */
  gradient?: string;
  /** Selected preset identifier */
  presetId?: string;
  /** Normalized photo URL (/api/v1/assets/... or compact data URL) */
  imageSrc?: string;
  /** Seamless 2x2 mirrored tile image URL for infinite mirror-tile mode */
  mirrorTileSrc?: string;
  imageMeta?: CanvasBackgroundImageMeta;
  fitMode: BackgroundFitMode;
  focalPoint: BackgroundFocalPoint;
  /** Soft background blur in px (0–20) to keep notes/text sharp and readable */
  blurPx: number;
  /** Readability veil opacity (0–0.85) to prevent busy photos from drowning out content */
  veilOpacity: number;
  veilMode: BackgroundVeilMode;
  /** Color saturation percentage (0 = monochrome, 100 = vivid) */
  saturation: number;
  /** Overall background layer opacity (0.15–1) */
  opacity: number;
  /** Tile size scale multiplier for mirror-tile mode (0.5–2) */
  tileScale?: number;
}

export const DEFAULT_CANVAS_BACKGROUND: CanvasBackgroundConfig = {
  kind: 'surface',
  fitMode: 'smart-cover',
  focalPoint: 'center',
  blurPx: 4,
  veilOpacity: 0.52,
  veilMode: 'auto',
  saturation: 75,
  opacity: 0.9,
  tileScale: 1,
};

export interface CanvasSettings {
  gridStyle: GridStyle;
  gridSize: number;
  snapToGrid: boolean;
  showMinimap: boolean;
  showPropertiesPanel: boolean;
  showOriginGuides: boolean;
  wheelMode: WheelMode;
  canvasSurface: 'default' | 'warm' | 'blueprint';
  customBackground?: CanvasBackgroundConfig;
}

export interface CanvasContextMenuState {
  isOpen: boolean;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8.0;

export const ZOOM_PRESETS: readonly number[] = [
  0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8,
];

export const DEFAULT_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  scale: 1,
};

export const DEFAULT_CANVAS_SETTINGS: CanvasSettings = {
  gridStyle: 'dots',
  gridSize: 24,
  snapToGrid: true,
  showMinimap: true,
  showPropertiesPanel: true,
  showOriginGuides: true,
  wheelMode: 'auto',
  canvasSurface: 'default',
};
