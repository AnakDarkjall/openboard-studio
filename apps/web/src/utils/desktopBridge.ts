export interface WebviewStampImageEvent {
  webContentsId: number;
  url: string;
  alt: string;
}

export interface WebviewStampTextEvent {
  webContentsId: number;
  text: string;
  kind: 'sticky' | 'text';
  sourceUrl: string;
  sourceTitle: string;
}

export interface WebviewOpenTabEvent {
  webContentsId: number;
  url: string;
}

export interface AdBlockerState {
  enabled: boolean;
  blockedCount: number;
}

export interface CaptureWebviewResult {
  dataUrl: string;
  width: number;
  height: number;
}

export interface UploadToWebviewResult {
  ok: boolean;
  method?: 'file-input' | 'dropzone' | 'paste';
  pageTitle?: string;
  error?: string;
}

export interface LocalChromeBookmarksResult {
  ok: boolean;
  source?: string;
  folders?: string[];
  bookmarks?: Array<{ title: string; url: string; folderName: string }>;
  error?: string;
}

export interface DesktopWindowEntry {
  hwnd: number;
  pid: number;
  processName: string;
  title: string;
  minimized: boolean;
  maximized: boolean;
  rect: { x: number; y: number; width: number; height: number };
  sourceId: string;
  thumbnailDataUrl?: string;
  appIconDataUrl?: string;
}

export interface ListDesktopWindowsResult {
  ok: boolean;
  windows: DesktopWindowEntry[];
  error?: string;
}

export interface LaunchDesktopAppResult {
  ok: boolean;
  window?: DesktopWindowEntry;
  error?: string;
}

export interface SyncNativeWindowResult {
  ok: boolean;
  accessDenied?: boolean;
  notFound?: boolean;
  screenRect?: { x: number; y: number; width: number; height: number };
  rect?: { x: number; y: number; width: number; height: number };
  error?: string;
}

export interface CheckNativeWindowResult {
  ok: boolean;
  alive: boolean;
  minimized: boolean;
  title: string;
  foregroundHwnd: number;
  openboardHwnd: number;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface HostWindowLifecycleEvent {
  type: 'bounds-changed' | 'focus' | 'minimize' | 'blur-external';
}

export interface OpenBoardDesktopBridge {
  isElectron: true;
  platform: string;
  electronVersion: string;
  chromeVersion: string;
  openExternal: (url: string) => Promise<boolean>;
  captureWebviewRect: (
    webContentsId: number,
    rect?: { x: number; y: number; width: number; height: number }
  ) => Promise<CaptureWebviewResult | null>;
  copyImageToClipboard?: (dataUrl: string) => Promise<boolean>;
  prepareDragFile?: (
    dataUrl: string,
    filename: string
  ) => Promise<string | null>;
  startFileDrag?: (filePath: string) => void;
  uploadImageToWebview?: (payload: {
    dataUrl: string;
    filename: string;
    targetWebContentsId?: number | null;
  }) => Promise<UploadToWebviewResult>;
  setWebviewDeviceMode?: (
    webContentsId: number,
    mode: 'desktop' | 'mobile'
  ) => Promise<boolean>;
  getAdBlockerState?: () => Promise<AdBlockerState>;
  setAdBlockerEnabled?: (enabled: boolean) => Promise<AdBlockerState>;
  importLocalChromeBookmarks?: () => Promise<LocalChromeBookmarksResult>;
  selectCaptureWindowSource?: (payload: {
    sourceId?: string;
    hwnd?: number;
  }) => Promise<boolean>;
  listDesktopWindows?: () => Promise<ListDesktopWindowsResult>;
  pickDesktopAppFile?: () => Promise<string | null>;
  launchDesktopApp?: (targetPath: string) => Promise<LaunchDesktopAppResult>;
  syncNativeWindow?: (payload: {
    hwnd: number;
    dipRect: { x: number; y: number; width: number; height: number };
    topmost?: boolean;
    focus?: boolean;
  }) => Promise<SyncNativeWindowResult>;
  releaseNativeWindow?: (
    hwnd: number,
    pushBehindHost?: boolean
  ) => Promise<boolean>;
  releaseAllNativeWindows?: () => Promise<boolean>;
  focusNativeWindow?: (hwnd: number) => Promise<boolean>;
  checkNativeWindow?: (hwnd: number) => Promise<CheckNativeWindowResult>;
  captureDesktopWindowFrame?: (payload: {
    sourceId?: string;
    hwnd?: number;
    width?: number;
    height?: number;
  }) => Promise<CaptureWebviewResult | null>;
  onHostWindowEvent?: (
    callback: (payload: HostWindowLifecycleEvent) => void
  ) => () => void;
  onWebviewStampImage: (
    callback: (payload: WebviewStampImageEvent) => void
  ) => () => void;
  onWebviewStampText?: (
    callback: (payload: WebviewStampTextEvent) => void
  ) => () => void;
  onWebviewOpenTab?: (
    callback: (payload: WebviewOpenTabEvent) => void
  ) => () => void;
  onAdBlockerStats?: (
    callback: (payload: AdBlockerState) => void
  ) => () => void;
}

declare global {
  interface Window {
    openboardDesktop?: OpenBoardDesktopBridge;
  }
}

let lastActiveWebviewId: number | null = null;

export function setLastActiveWebviewId(id: number | null): void {
  if (typeof id === 'number' && id > 0) {
    lastActiveWebviewId = id;
  } else if (id === null) {
    lastActiveWebviewId = null;
  }
}

export function getLastActiveWebviewId(): number | null {
  return lastActiveWebviewId;
}

export function getOpenBoardDesktopBridge(): OpenBoardDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.openboardDesktop?.isElectron ? window.openboardDesktop : null;
}

export function isElectronDesktop(): boolean {
  return Boolean(getOpenBoardDesktopBridge());
}
