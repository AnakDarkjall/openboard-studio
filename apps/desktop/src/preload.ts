import { contextBridge, ipcRenderer } from 'electron';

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

const desktopApi = {
  isElectron: true as const,
  platform: process.platform,
  electronVersion: process.versions.electron ?? '',
  chromeVersion: process.versions.chrome ?? '',

  openExternal: (url: string): Promise<boolean> =>
    ipcRenderer.invoke('openboard:open-external', url),

  captureWebviewRect: (
    webContentsId: number,
    rect?: { x: number; y: number; width: number; height: number }
  ): Promise<CaptureWebviewResult | null> =>
    ipcRenderer.invoke('openboard:capture-webview-rect', {
      webContentsId,
      rect,
    }),

  copyImageToClipboard: (dataUrl: string): Promise<boolean> =>
    ipcRenderer.invoke('openboard:copy-image-to-clipboard', dataUrl),

  prepareDragFile: (
    dataUrl: string,
    filename: string
  ): Promise<string | null> =>
    ipcRenderer.invoke('openboard:prepare-drag-file', { dataUrl, filename }),

  startFileDrag: (filePath: string): void => {
    ipcRenderer.send('openboard:start-file-drag', { filePath });
  },

  uploadImageToWebview: (payload: {
    dataUrl: string;
    filename: string;
    targetWebContentsId?: number | null;
  }): Promise<UploadToWebviewResult> =>
    ipcRenderer.invoke('openboard:upload-image-to-webview', payload),

  setWebviewDeviceMode: (
    webContentsId: number,
    mode: 'desktop' | 'mobile'
  ): Promise<boolean> =>
    ipcRenderer.invoke('openboard:set-webview-device-mode', {
      webContentsId,
      mode,
    }),

  getAdBlockerState: (): Promise<AdBlockerState> =>
    ipcRenderer.invoke('openboard:get-adblock-state'),

  setAdBlockerEnabled: (enabled: boolean): Promise<AdBlockerState> =>
    ipcRenderer.invoke('openboard:set-adblock-enabled', enabled),

  importLocalChromeBookmarks: (): Promise<LocalChromeBookmarksResult> =>
    ipcRenderer.invoke('openboard:import-local-chrome-bookmarks'),

  selectCaptureWindowSource: (payload: {
    sourceId?: string;
    hwnd?: number;
  }): Promise<boolean> =>
    ipcRenderer.invoke('openboard:select-capture-window-source', payload),

  listDesktopWindows: (): Promise<ListDesktopWindowsResult> =>
    ipcRenderer.invoke('openboard:list-desktop-windows'),

  pickDesktopAppFile: (): Promise<string | null> =>
    ipcRenderer.invoke('openboard:pick-desktop-app-file'),

  launchDesktopApp: (targetPath: string): Promise<LaunchDesktopAppResult> =>
    ipcRenderer.invoke('openboard:launch-desktop-app', { targetPath }),

  syncNativeWindow: (payload: {
    hwnd: number;
    dipRect: { x: number; y: number; width: number; height: number };
    topmost?: boolean;
    focus?: boolean;
  }): Promise<SyncNativeWindowResult> =>
    ipcRenderer.invoke('openboard:sync-native-window', payload),

  releaseNativeWindow: (
    hwnd: number,
    pushBehindHost = true
  ): Promise<boolean> =>
    ipcRenderer.invoke('openboard:release-native-window', {
      hwnd,
      pushBehindHost,
    }),

  releaseAllNativeWindows: (): Promise<boolean> =>
    ipcRenderer.invoke('openboard:release-all-native-windows'),

  focusNativeWindow: (hwnd: number): Promise<boolean> =>
    ipcRenderer.invoke('openboard:focus-native-window', hwnd),

  checkNativeWindow: (hwnd: number): Promise<CheckNativeWindowResult> =>
    ipcRenderer.invoke('openboard:check-native-window', hwnd),

  captureDesktopWindowFrame: (payload: {
    sourceId?: string;
    hwnd?: number;
    width?: number;
    height?: number;
  }): Promise<CaptureWebviewResult | null> =>
    ipcRenderer.invoke('openboard:capture-desktop-window-frame', payload),

  onHostWindowEvent: (
    callback: (payload: HostWindowLifecycleEvent) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: HostWindowLifecycleEvent
    ) => {
      callback(payload);
    };
    ipcRenderer.on('openboard:host-window-event', listener);
    return () => {
      ipcRenderer.removeListener('openboard:host-window-event', listener);
    };
  },

  onWebviewStampImage: (
    callback: (payload: WebviewStampImageEvent) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: WebviewStampImageEvent
    ) => {
      callback(payload);
    };
    ipcRenderer.on('openboard:webview-stamp-image', listener);
    return () => {
      ipcRenderer.removeListener('openboard:webview-stamp-image', listener);
    };
  },

  onWebviewStampText: (
    callback: (payload: WebviewStampTextEvent) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: WebviewStampTextEvent
    ) => {
      callback(payload);
    };
    ipcRenderer.on('openboard:webview-stamp-text', listener);
    return () => {
      ipcRenderer.removeListener('openboard:webview-stamp-text', listener);
    };
  },

  onWebviewOpenTab: (
    callback: (payload: WebviewOpenTabEvent) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: WebviewOpenTabEvent
    ) => {
      callback(payload);
    };
    ipcRenderer.on('openboard:webview-open-tab', listener);
    return () => {
      ipcRenderer.removeListener('openboard:webview-open-tab', listener);
    };
  },

  onAdBlockerStats: (
    callback: (payload: AdBlockerState) => void
  ): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: AdBlockerState
    ) => {
      callback(payload);
    };
    ipcRenderer.on('openboard:adblock-stats', listener);
    return () => {
      ipcRenderer.removeListener('openboard:adblock-stats', listener);
    };
  },
};

contextBridge.exposeInMainWorld('openboardDesktop', desktopApi);
