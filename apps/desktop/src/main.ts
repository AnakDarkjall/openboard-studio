import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem as ElectronClipboardItem,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  shell,
  webContents,
  type MenuItemConstructorOptions,
} from 'electron';
import { shouldBlockAdRequest } from './adBlocker.js';
import {
  parseHwndFromCaptureSourceId,
  WinWindowBridge,
} from './winWindowBridge.js';

const BACKEND_PORT = Number(process.env.OPENBOARD_SERVER_PORT || 4000);
const BACKEND_ORIGIN = `http://127.0.0.1:${BACKEND_PORT}`;
const DEV_FRONTEND_URL = process.env.OPENBOARD_DESKTOP_URL || 'http://localhost:5173';
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SERVER_DIR = path.join(REPO_ROOT, 'apps', 'server');
const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps', 'web', 'dist');
const WEBVIEW_PARTITION = 'persist:openboard-browser';
const MOBILE_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36';

let mainWindow: BrowserWindow | null = null;
let managedBackendProcess: ChildProcess | null = null;
let staticFrontendServer: http.Server | null = null;
let adBlockEnabled = true;
let adBlockBlockedCount = 0;
let adBlockNotifyTimer: NodeJS.Timeout | null = null;
const winWindowBridge = new WinWindowBridge();
let pendingCaptureSource: {
  sourceId?: string;
  hwnd?: number;
  expiresAt: number;
} | null = null;
let blurCheckTimer: NodeJS.Timeout | null = null;

function getMainWindowHwnd(): number {
  if (!mainWindow || mainWindow.isDestroyed()) return 0;
  try {
    const buf = mainWindow.getNativeWindowHandle();
    if (buf.length >= 8) return Number(buf.readBigInt64LE(0));
    if (buf.length >= 4) return buf.readInt32LE(0);
  } catch {
    // ignore
  }
  return 0;
}

function emitHostWindowEvent(
  type: 'bounds-changed' | 'focus' | 'minimize' | 'blur-external'
): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('openboard:host-window-event', { type });
}

function broadcastAdBlockStats(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('openboard:adblock-stats', {
    enabled: adBlockEnabled,
    blockedCount: adBlockBlockedCount,
  });
}

function scheduleAdBlockStatsBroadcast(): void {
  if (adBlockNotifyTimer) return;
  adBlockNotifyTimer = setTimeout(() => {
    adBlockNotifyTimer = null;
    broadcastAdBlockStats();
  }, 300);
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function isHttpEndpointUp(url: string, timeoutMs = 1200): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

async function ensureBackendRunning(): Promise<void> {
  if (await isHttpEndpointUp(`${BACKEND_ORIGIN}/api/v1/health`, 1000)) {
    return;
  }

  const tsxCli = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const srcEntry = path.join(SERVER_DIR, 'src', 'index.ts');
  const distEntry = path.join(SERVER_DIR, 'dist', 'index.js');
  const nodeCmd = process.platform === 'win32' ? 'node.exe' : 'node';

  if (fs.existsSync(tsxCli) && fs.existsSync(srcEntry)) {
    managedBackendProcess = spawn(nodeCmd, [tsxCli, srcEntry], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: String(BACKEND_PORT),
      },
      stdio: 'ignore',
    });
  } else if (fs.existsSync(srcEntry)) {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    managedBackendProcess = spawn(npmCmd, ['run', 'dev'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: String(BACKEND_PORT),
      },
      stdio: 'ignore',
    });
  } else if (fs.existsSync(distEntry)) {
    managedBackendProcess = spawn(nodeCmd, [distEntry], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: String(BACKEND_PORT),
      },
      stdio: 'ignore',
    });
  } else {
    return;
  }

  const deadline = Date.now() + 18_000;
  while (Date.now() < deadline) {
    if (await isHttpEndpointUp(`${BACKEND_ORIGIN}/api/v1/health`, 800)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.ico':
      return 'image/x-icon';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.woff2':
      return 'font/woff2';
    case '.woff':
      return 'font/woff';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Starts a lightweight embedded localhost server serving built `apps/web/dist`
 * and reverse-proxying `/api/*` + `/ws/*` to the local Fastify backend when Vite
 * dev server is not running.
 */
async function startEmbeddedFrontendServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = req.url || '/';

      // Reverse-proxy REST API calls to local Fastify server
      if (reqUrl.startsWith('/api/')) {
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: BACKEND_PORT,
            path: reqUrl,
            method: req.method,
            headers: {
              ...req.headers,
              host: `127.0.0.1:${BACKEND_PORT}`,
            },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res, { end: true });
          }
        );
        proxyReq.on('error', () => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' });
          }
          res.end(JSON.stringify({ error: { code: 'BACKEND_OFFLINE', message: 'Local server offline' } }));
        });
        req.pipe(proxyReq, { end: true });
        return;
      }

      // Serve static built frontend assets with SPA fallback
      const pathname = decodeURIComponent(reqUrl.split('?')[0] || '/');
      const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      let targetFile = path.join(WEB_DIST_DIR, normalized === '/' ? 'index.html' : normalized);
      if (!targetFile.startsWith(WEB_DIST_DIR) || !fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
        targetFile = path.join(WEB_DIST_DIR, 'index.html');
      }

      fs.readFile(targetFile, (err, content) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': getMimeType(targetFile) });
        res.end(content);
      });
    });

    // Forward WebSocket upgrades (/ws/*) transparently to Fastify backend
    server.on('upgrade', (req, clientSocket, head) => {
      const upstream = net.connect(BACKEND_PORT, '127.0.0.1', () => {
        const headers = Object.entries(req.headers)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v ?? ''}`)
          .join('\r\n');
        upstream.write(
          `${req.method || 'GET'} ${req.url || '/'} HTTP/${req.httpVersion}\r\n${headers}\r\n\r\n`
        );
        if (head.length > 0) upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
      upstream.on('error', () => clientSocket.destroy());
      clientSocket.on('error', () => upstream.destroy());
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind embedded frontend server'));
        return;
      }
      staticFrontendServer = server;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

async function resolveFrontendEntryUrl(): Promise<string> {
  if (process.env.OPENBOARD_DESKTOP_URL) {
    return process.env.OPENBOARD_DESKTOP_URL;
  }
  if (await isHttpEndpointUp(DEV_FRONTEND_URL, 900)) {
    return DEV_FRONTEND_URL;
  }
  if (fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))) {
    return startEmbeddedFrontendServer();
  }
  return DEV_FRONTEND_URL;
}

function setupWebviewSecurityAndContextMenus(): void {
  // Restrict unsolicited sensitive permissions inside embedded webviews
  const browserPartitionSession = session.fromPartition(WEBVIEW_PARTITION);
  browserPartitionSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = new Set(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'media']);
    callback(allowed.has(permission));
  });

  // Built-in lightweight ad & tracker blocker for embedded webviews
  browserPartitionSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      if (adBlockEnabled && shouldBlockAdRequest(details.url, details.resourceType)) {
        adBlockBlockedCount += 1;
        scheduleAdBlockStatsBroadcast();
        callback({ cancel: true });
        return;
      }
      callback({ cancel: false });
    }
  );

  // Enable getDisplayMedia (Targeted Windows Desktop App 60 FPS OR Chrome Mirror) cleanly inside Electron
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const target =
        pendingCaptureSource && Date.now() < pendingCaptureSource.expiresAt
          ? pendingCaptureSource
          : null;
      pendingCaptureSource = null;

      const sources = await desktopCapturer.getSources({
        types: target ? ['window'] : ['window', 'screen'],
      });

      let preferred = undefined;
      if (target) {
        preferred =
          (target.sourceId
            ? sources.find((s) => s.id === target.sourceId)
            : undefined) ??
          (typeof target.hwnd === 'number' && target.hwnd > 0
            ? sources.find(
                (s) => parseHwndFromCaptureSourceId(s.id) === target.hwnd
              )
            : undefined);
      }

      if (!preferred) {
        preferred =
          sources.find(
            (s) =>
              /chrome|edge|firefox/i.test(s.name) && !/openboard/i.test(s.name)
          ) ??
          sources.find((s) => !/openboard/i.test(s.name)) ??
          sources[0];
      }

      if (preferred) {
        callback({ video: preferred });
      } else {
        callback({});
      }
    } catch {
      callback({});
    }
  });

  // Harden every embedded <webview> created inside the Smart Web Browser widget
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;

    // Keep target="_blank" links inside the same in-canvas webview instead of spawning rogue windows
    contents.setWindowOpenHandler(({ url }) => {
      if (isSafeHttpUrl(url)) {
        void contents.loadURL(url);
      }
      return { action: 'deny' };
    });

    // Block unsafe local/non-HTTP navigations inside embedded webviews
    contents.on('will-navigate', (navEvent, targetUrl) => {
      if (targetUrl !== 'about:blank' && !isSafeHttpUrl(targetUrl)) {
        navEvent.preventDefault();
      }
    });

    // Native right-click menu on photos, text, links & pages inside the 60 FPS webview!
    contents.on('context-menu', (_ctxEvent, params) => {
      const items: MenuItemConstructorOptions[] = [];

      if (params.mediaType === 'image' && params.srcURL) {
        items.push({
          label: 'Kirim Foto ke Kanvas OpenBoard',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('openboard:webview-stamp-image', {
                webContentsId: contents.id,
                url: params.srcURL,
                alt: params.altText?.trim() || contents.getTitle() || 'Web Photo',
              });
            }
          },
        });
        items.push({
          label: 'Salin Alamat Gambar',
          click: () => clipboard.writeText(params.srcURL),
        });
        items.push({ type: 'separator' });
      }

      const selectedText = params.selectionText?.trim() ?? '';
      if (selectedText.length > 0) {
        items.push({
          label: 'Kirim Teks ke Sticky Note',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('openboard:webview-stamp-text', {
                webContentsId: contents.id,
                text: selectedText,
                kind: 'sticky',
                sourceUrl: contents.getURL(),
                sourceTitle: contents.getTitle() || '',
              });
            }
          },
        });
        items.push({
          label: 'Kirim Teks ke Text Box',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('openboard:webview-stamp-text', {
                webContentsId: contents.id,
                text: selectedText,
                kind: 'text',
                sourceUrl: contents.getURL(),
                sourceTitle: contents.getTitle() || '',
              });
            }
          },
        });
        items.push({ role: 'copy', label: 'Salin Teks' });
        items.push({ type: 'separator' });
      }

      if (params.linkURL && isSafeHttpUrl(params.linkURL)) {
        items.push({
          label: 'Buka Link di Tab Baru',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('openboard:webview-open-tab', {
                webContentsId: contents.id,
                url: params.linkURL,
              });
            }
          },
        });
        items.push({
          label: 'Salin Alamat Link',
          click: () => clipboard.writeText(params.linkURL),
        });
        items.push({ type: 'separator' });
      }

      if (params.isEditable) {
        items.push({ role: 'cut', label: 'Potong' });
        items.push({ role: 'paste', label: 'Tempel' });
        items.push({ type: 'separator' });
      }

      items.push({
        label: 'Kembali',
        enabled: contents.navigationHistory.canGoBack(),
        click: () => contents.navigationHistory.goBack(),
      });
      items.push({
        label: 'Maju',
        enabled: contents.navigationHistory.canGoForward(),
        click: () => contents.navigationHistory.goForward(),
      });
      items.push({
        label: 'Muat Ulang',
        click: () => contents.reload(),
      });
      items.push({ type: 'separator' });
      items.push({
        label: 'Buka Halaman di Chrome Asli',
        click: () => {
          const currentUrl = contents.getURL();
          if (isSafeHttpUrl(currentUrl)) {
            void shell.openExternal(currentUrl);
          }
        },
      });

      const menu = Menu.buildFromTemplate(items);
      if (mainWindow && !mainWindow.isDestroyed()) {
        menu.popup({ window: mainWindow });
      }
    });
  });
}

function setupIpcHandlers(): void {
  ipcMain.handle('openboard:open-external', async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !isSafeHttpUrl(rawUrl)) {
      return false;
    }
    await shell.openExternal(rawUrl);
    return true;
  });

  ipcMain.handle(
    'openboard:set-webview-device-mode',
    async (
      _event,
      payload: { webContentsId?: number; mode?: 'desktop' | 'mobile' }
    ) => {
      if (typeof payload?.webContentsId !== 'number') return false;
      const wc = webContents.fromId(payload.webContentsId);
      if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') {
        return false;
      }
      const mode = payload.mode === 'mobile' ? 'mobile' : 'desktop';
      const defaultDesktopUa = session
        .fromPartition(WEBVIEW_PARTITION)
        .getUserAgent();
      wc.setUserAgent(mode === 'mobile' ? MOBILE_USER_AGENT : defaultDesktopUa);
      return true;
    }
  );

  ipcMain.handle('openboard:get-adblock-state', () => ({
    enabled: adBlockEnabled,
    blockedCount: adBlockBlockedCount,
  }));

  ipcMain.handle('openboard:set-adblock-enabled', (_event, enabled: unknown) => {
    adBlockEnabled = Boolean(enabled);
    broadcastAdBlockStats();
    return {
      enabled: adBlockEnabled,
      blockedCount: adBlockBlockedCount,
    };
  });

  ipcMain.handle(
    'openboard:copy-image-to-clipboard',
    async (_event, rawDataUrl: unknown) => {
      if (typeof rawDataUrl !== 'string' || !rawDataUrl.startsWith('data:image/')) {
        return false;
      }
      try {
        const img = nativeImage.createFromDataURL(rawDataUrl);
        if (img.isEmpty()) return false;
        const pngBuf = img.toPNG();
        const blob = new Blob([new Uint8Array(pngBuf)], { type: 'image/png' });
        await clipboard.write([
          new ElectronClipboardItem({ 'image/png': blob }),
        ]);
        return true;
      } catch {
        return false;
      }
    }
  );

  const dragTempDir = path.join(app.getPath('temp'), 'openboard-drag');

  const cleanupStaleDragFiles = () => {
    try {
      if (!fs.existsSync(dragTempDir)) return;
      const cutoff = Date.now() - 30 * 60 * 1000;
      for (const entry of fs.readdirSync(dragTempDir)) {
        const full = path.join(dragTempDir, entry);
        try {
          const stat = fs.statSync(full);
          if (stat.isFile() && stat.mtimeMs < cutoff) {
            fs.unlinkSync(full);
          }
        } catch {
          // Ignore locked temp files
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  ipcMain.handle(
    'openboard:prepare-drag-file',
    async (_event, payload: { dataUrl?: string; filename?: string }) => {
      const rawDataUrl = payload?.dataUrl;
      if (typeof rawDataUrl !== 'string') return null;
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(
        rawDataUrl.trim()
      );
      if (!match) return null;

      try {
        const ext = match[1]!.toLowerCase() === 'jpeg' ? 'jpg' : match[1]!.toLowerCase();
        const buf = Buffer.from(match[2]!, 'base64');
        if (buf.length === 0 || buf.length > 25 * 1024 * 1024) return null;

        fs.mkdirSync(dragTempDir, { recursive: true });
        cleanupStaleDragFiles();

        const baseName =
          String(payload?.filename || 'openboard-image')
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-z0-9-_]+/gi, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 48) || 'openboard-image';
        const uniqueSuffix = crypto.randomBytes(4).toString('hex');
        const targetPath = path.join(dragTempDir, `${baseName}-${uniqueSuffix}.${ext}`);
        await fs.promises.writeFile(targetPath, buf);
        return targetPath;
      } catch {
        return null;
      }
    }
  );

  ipcMain.on(
    'openboard:start-file-drag',
    (event, payload: { filePath?: string }) => {
      if (typeof payload?.filePath !== 'string' || !payload.filePath) return;
      const resolvedDir = path.resolve(dragTempDir);
      const resolvedFile = path.resolve(payload.filePath);
      if (
        !resolvedFile.startsWith(resolvedDir + path.sep) ||
        !fs.existsSync(resolvedFile)
      ) {
        return;
      }
      try {
        const rawIcon = nativeImage.createFromPath(resolvedFile);
        const icon = rawIcon.isEmpty()
          ? nativeImage.createEmpty()
          : rawIcon.resize({ width: 96, quality: 'good' });
        event.sender.startDrag({
          file: resolvedFile,
          icon,
        });
      } catch {
        // Ignore OS drag cancellation
      }
    }
  );

  ipcMain.handle(
    'openboard:upload-image-to-webview',
    async (
      _event,
      payload: {
        dataUrl?: string;
        filename?: string;
        targetWebContentsId?: number | null;
      }
    ) => {
      const rawDataUrl = payload?.dataUrl;
      if (typeof rawDataUrl !== 'string' || !rawDataUrl.startsWith('data:image/')) {
        return { ok: false, error: 'Data gambar tidak valid.' };
      }
      const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(
        rawDataUrl.trim()
      );
      if (!match) {
        return { ok: false, error: 'Format base64 gambar tidak didukung.' };
      }

      const mimeType = match[1]!.toLowerCase();
      const base64Body = match[2]!;
      const safeName =
        String(payload?.filename || 'openboard-image.png')
          .replace(/[^a-z0-9._-]+/gi, '-')
          .slice(0, 64) || 'openboard-image.png';

      let targetWc =
        typeof payload?.targetWebContentsId === 'number' &&
        payload.targetWebContentsId > 0
          ? webContents.fromId(payload.targetWebContentsId)
          : undefined;
      if (!targetWc || targetWc.isDestroyed() || targetWc.getType() !== 'webview') {
        const allWebviews = webContents
          .getAllWebContents()
          .filter((wc) => !wc.isDestroyed() && wc.getType() === 'webview');
        targetWc = allWebviews[allWebviews.length - 1];
      }

      if (!targetWc) {
        return {
          ok: false,
          error: 'Belum ada Native Browser 60 FPS yang terbuka di board ini.',
        };
      }

      const injectScript = `(() => {
        try {
          const b64 = ${JSON.stringify(base64Body)};
          const mime = ${JSON.stringify(mimeType)};
          const fileName = ${JSON.stringify(safeName)};
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const file = new File([bytes], fileName, { type: mime, lastModified: Date.now() });
          const makeDt = () => {
            const dt = new DataTransfer();
            dt.items.add(file);
            return dt;
          };

          const isVisible = (el) => {
            if (!el || !(el instanceof Element)) return false;
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          };

          // 1. Prioritize <input type="file"> inside an open dialog/modal (e.g. Pinterest Visual Search, ChatGPT, Google Lens)
          const allFileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
          const imageInputs = allFileInputs.filter((inp) => {
            const acc = (inp.getAttribute('accept') || '').toLowerCase();
            return !acc || acc.includes('image') || acc.includes('png') || acc.includes('jpg') || acc.includes('jpeg') || acc.includes('*');
          });
          const scoreInput = (inp) => {
            let s = 0;
            const inDialog = Boolean(inp.closest('[role="dialog"], [aria-modal="true"], [data-test-id*="visual"], [data-test-id*="upload"], [class*="modal" i], [class*="popover" i]'));
            if (inDialog) s += 100;
            if (isVisible(inp) || isVisible(inp.parentElement)) s += 40;
            const label = (inp.getAttribute('aria-label') || inp.id || inp.name || '').toLowerCase();
            if (/image|photo|search|upload|visual|file/.test(label)) s += 20;
            return s;
          };
          imageInputs.sort((a, b) => scoreInput(b) - scoreInput(a));

          if (imageInputs.length > 0) {
            const targetInput = imageInputs[0];
            const dt = makeDt();
            try {
              const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files');
              if (desc && desc.set) {
                desc.set.call(targetInput, dt.files);
              } else {
                targetInput.files = dt.files;
              }
            } catch {
              targetInput.files = dt.files;
            }
            targetInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            targetInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            return { ok: true, method: 'file-input' };
          }

          // 2. Fallback: find an active drag-and-drop upload zone in dialogs or viewport
          const dropCandidates = Array.from(
            document.querySelectorAll('[role="dialog"], [aria-modal="true"], [data-test-id*="drop"], [class*="dropzone" i], [class*="upload" i]')
          ).filter(isVisible);
          const dropTarget =
            dropCandidates.find((el) => /drag and drop|choose a file|upload an image|drop.*image/i.test(el.textContent || '')) ||
            dropCandidates[0];
          if (dropTarget) {
            const dt = makeDt();
            for (const evtName of ['dragenter', 'dragover', 'drop']) {
              const ev = new DragEvent(evtName, {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
              });
              dropTarget.dispatchEvent(ev);
            }
            return { ok: true, method: 'dropzone' };
          }

          // 3. Fallback: paste into focused editor (ChatGPT, Gemini, Notion, Discord)
          const active = document.activeElement;
          if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable)) {
            const dt = makeDt();
            const pasteEvent = new ClipboardEvent('paste', {
              bubbles: true,
              cancelable: true,
              clipboardData: dt,
            });
            active.dispatchEvent(pasteEvent);
            return { ok: true, method: 'paste' };
          }

          return { ok: false, error: 'Kotak upload tidak ditemukan di halaman browser aktif.' };
        } catch (err) {
          return { ok: false, error: String(err && err.message ? err.message : err) };
        }
      })()`;

      try {
        const res = (await targetWc.executeJavaScript(injectScript, true)) as {
          ok: boolean;
          method?: 'file-input' | 'dropzone' | 'paste';
          error?: string;
        };
        return {
          ...res,
          pageTitle: targetWc.getTitle() || targetWc.getURL(),
        };
      } catch {
        return {
          ok: false,
          error: 'Gagal mengirim gambar ke halaman browser aktif.',
        };
      }
    }
  );

  ipcMain.handle(
    'openboard:capture-webview-rect',
    async (
      _event,
      payload: {
        webContentsId?: number;
        rect?: { x: number; y: number; width: number; height: number };
      }
    ) => {
      if (typeof payload?.webContentsId !== 'number') return null;
      const wc = webContents.fromId(payload.webContentsId);
      if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') {
        return null;
      }

      try {
        const rawRect = payload.rect;
        const captureRect =
          rawRect &&
          Number.isFinite(rawRect.width) &&
          Number.isFinite(rawRect.height) &&
          rawRect.width >= 16 &&
          rawRect.height >= 16
            ? {
                x: Math.max(0, Math.round(rawRect.x)),
                y: Math.max(0, Math.round(rawRect.y)),
                width: Math.max(16, Math.round(rawRect.width)),
                height: Math.max(16, Math.round(rawRect.height)),
              }
            : undefined;

        const image = captureRect
          ? await wc.capturePage(captureRect)
          : await wc.capturePage();
        const size = image.getSize();
        if (size.width <= 0 || size.height <= 0) return null;
        return {
          dataUrl: image.toDataURL(),
          width: size.width,
          height: size.height,
        };
      } catch {
        return null;
      }
    }
  );

  // Read-only 1-click import of local Chrome / Edge / Brave bookmarks JSON
  ipcMain.handle('openboard:import-local-chrome-bookmarks', async () => {
    interface ChromiumBookmarkNode {
      type?: string;
      name?: string;
      url?: string;
      children?: ChromiumBookmarkNode[];
    }

    const candidates: Array<{ source: string; filePath: string }> = [];
    if (process.platform === 'win32') {
      const localAppData =
        process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
      candidates.push(
        {
          source: 'Google Chrome',
          filePath: path.join(
            localAppData,
            'Google',
            'Chrome',
            'User Data',
            'Default',
            'Bookmarks'
          ),
        },
        {
          source: 'Microsoft Edge',
          filePath: path.join(
            localAppData,
            'Microsoft',
            'Edge',
            'User Data',
            'Default',
            'Bookmarks'
          ),
        },
        {
          source: 'Brave Browser',
          filePath: path.join(
            localAppData,
            'BraveSoftware',
            'Brave-Browser',
            'User Data',
            'Default',
            'Bookmarks'
          ),
        }
      );
    } else if (process.platform === 'darwin') {
      const appSupport = path.join(os.homedir(), 'Library', 'Application Support');
      candidates.push(
        {
          source: 'Google Chrome',
          filePath: path.join(appSupport, 'Google', 'Chrome', 'Default', 'Bookmarks'),
        },
        {
          source: 'Microsoft Edge',
          filePath: path.join(appSupport, 'Microsoft Edge', 'Default', 'Bookmarks'),
        }
      );
    } else {
      const cfg = path.join(os.homedir(), '.config');
      candidates.push(
        {
          source: 'Google Chrome',
          filePath: path.join(cfg, 'google-chrome', 'Default', 'Bookmarks'),
        },
        {
          source: 'Chromium',
          filePath: path.join(cfg, 'chromium', 'Default', 'Bookmarks'),
        }
      );
    }

    const found = candidates.find((c) => {
      try {
        return fs.existsSync(c.filePath) && fs.statSync(c.filePath).isFile();
      } catch {
        return false;
      }
    });

    if (!found) {
      return {
        ok: false,
        error:
          'File Bookmarks Chrome/Edge lokal tidak ditemukan. Kamu tetap bisa upload file bookmarks.html secara manual.',
      };
    }

    try {
      const raw = fs.readFileSync(found.filePath, 'utf8');
      const parsed = JSON.parse(raw) as {
        roots?: {
          bookmark_bar?: ChromiumBookmarkNode;
          other?: ChromiumBookmarkNode;
          synced?: ChromiumBookmarkNode;
        };
      };

      const foldersSet = new Set<string>();
      const bookmarks: Array<{ title: string; url: string; folderName: string }> = [];
      const MAX_BOOKMARKS = 500;

      const walk = (node: ChromiumBookmarkNode | undefined, folderName: string) => {
        if (!node || bookmarks.length >= MAX_BOOKMARKS) return;
        if (node.type === 'url' && typeof node.url === 'string') {
          if (isSafeHttpUrl(node.url)) {
            bookmarks.push({
              title: (node.name || node.url).trim().slice(0, 64),
              url: node.url.trim(),
              folderName,
            });
          }
          return;
        }
        if (Array.isArray(node.children)) {
          for (const child of node.children) {
            if (bookmarks.length >= MAX_BOOKMARKS) break;
            if (child.type === 'folder') {
              const childFolder =
                (child.name || '').trim().slice(0, 36) || folderName;
              if (childFolder && childFolder !== 'Bookmarks Bar') {
                foldersSet.add(childFolder);
              }
              walk(child, childFolder);
            } else {
              walk(child, folderName);
            }
          }
        }
      };

      walk(parsed.roots?.bookmark_bar, 'Bookmarks Bar');
      walk(parsed.roots?.other, 'Chrome Lainnya');
      walk(parsed.roots?.synced, 'Chrome Sync');

      if (bookmarks.length === 0) {
        return {
          ok: false,
          source: found.source,
          error: `Tidak ada bookmark HTTP/HTTPS di ${found.source}.`,
        };
      }

      return {
        ok: true,
        source: found.source,
        folders: Array.from(foldersSet),
        bookmarks,
      };
    } catch {
      return {
        ok: false,
        source: found.source,
        error: `Gagal membaca file Bookmarks ${found.source}.`,
      };
    }
  });

  // --- Windows Native Desktop App Embedding (Live 60 FPS + Native Synced Window) ---
  const SAFE_QUICK_LAUNCH_CMDS = new Set([
    'notepad.exe',
    'mspaint.exe',
    'calc.exe',
    'explorer.exe',
    'cmd.exe',
    'powershell.exe',
    'wt.exe',
    'code',
  ]);

  ipcMain.handle(
    'openboard:select-capture-window-source',
    (_event, payload: { sourceId?: string; hwnd?: number }) => {
      pendingCaptureSource = {
        sourceId:
          typeof payload?.sourceId === 'string' ? payload.sourceId : undefined,
        hwnd:
          typeof payload?.hwnd === 'number' && payload.hwnd > 0
            ? payload.hwnd
            : undefined,
        expiresAt: Date.now() + 10_000,
      };
      return true;
    }
  );

  ipcMain.handle('openboard:list-desktop-windows', async () => {
    if (process.platform !== 'win32') {
      return {
        ok: false,
        windows: [],
        error: 'Fitur Windows Desktop App saat ini mendukung sistem operasi Windows.',
      };
    }
    try {
      const [winList, captureSources] = await Promise.all([
        winWindowBridge.listWindows(process.pid),
        desktopCapturer
          .getSources({
            types: ['window'],
            thumbnailSize: { width: 280, height: 170 },
            fetchWindowIcons: true,
          })
          .catch(() => []),
      ]);

      const sourceByHwnd = new Map<
        number,
        (typeof captureSources)[number]
      >();
      const sourceByName = new Map<
        string,
        (typeof captureSources)[number]
      >();
      for (const src of captureSources) {
        const parsedHwnd = parseHwndFromCaptureSourceId(src.id);
        if (parsedHwnd) sourceByHwnd.set(parsedHwnd, src);
        if (src.name) sourceByName.set(src.name.trim().toLowerCase(), src);
      }

      const enriched = winList
        .filter((w) => !/openboard studio/i.test(w.title))
        .map((w) => {
          const matched =
            sourceByHwnd.get(w.hwnd) ??
            sourceByName.get(w.title.trim().toLowerCase());
          const thumbSize = matched?.thumbnail?.getSize();
          const iconSize = matched?.appIcon?.getSize();
          return {
            ...w,
            sourceId: matched?.id ?? `window:${w.hwnd}:0`,
            thumbnailDataUrl:
              thumbSize && thumbSize.width > 0 && thumbSize.height > 0
                ? matched!.thumbnail.toDataURL()
                : undefined,
            appIconDataUrl:
              iconSize && iconSize.width > 0 && iconSize.height > 0
                ? matched!.appIcon.toDataURL()
                : undefined,
          };
        })
        .sort((a, b) => Number(a.minimized) - Number(b.minimized));

      return { ok: true, windows: enriched };
    } catch (err) {
      return {
        ok: false,
        windows: [],
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar jendela Windows.',
      };
    }
  });

  ipcMain.handle('openboard:pick-desktop-app-file', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Pilih Aplikasi Windows (.exe / Shortcut)',
      filters: [
        { name: 'Windows Applications', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
      ],
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0] ?? null;
  });

  ipcMain.handle(
    'openboard:launch-desktop-app',
    async (_event, payload: { targetPath?: string }) => {
      if (process.platform !== 'win32') {
        return {
          ok: false,
          error: 'Peluncur aplikasi Windows hanya tersedia di Windows.',
        };
      }
      const rawPath = typeof payload?.targetPath === 'string' ? payload.targetPath.trim() : '';
      if (!rawPath) {
        return { ok: false, error: 'Path aplikasi tidak valid.' };
      }

      const isQuickPreset = SAFE_QUICK_LAUNCH_CMDS.has(rawPath.toLowerCase());
      if (!isQuickPreset) {
        const ext = path.extname(rawPath).toLowerCase();
        if (!['.exe', '.lnk', '.bat', '.cmd'].includes(ext) || !fs.existsSync(rawPath)) {
          return {
            ok: false,
            error: 'File aplikasi tidak ditemukan atau format bukan .exe/.lnk.',
          };
        }
      }

      const launchRes = await winWindowBridge.launchApp(rawPath, process.pid);
      if (!launchRes.ok || !launchRes.window) {
        return launchRes;
      }

      // Enrich with desktopCapturer sourceId + thumbnail (brief retry while DWM registers newly launched window)
      const w = launchRes.window;
      let sourceId = `window:${w.hwnd}:0`;
      let thumbnailDataUrl: string | undefined;
      let appIconDataUrl: string | undefined;
      try {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const sources = await desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 280, height: 170 },
            fetchWindowIcons: true,
          });
          const matched =
            sources.find((s) => parseHwndFromCaptureSourceId(s.id) === w.hwnd) ??
            sources.find(
              (s) =>
                w.title &&
                s.name.trim().toLowerCase() === w.title.trim().toLowerCase()
            );
          if (matched) {
            sourceId = matched.id;
            const ts = matched.thumbnail.getSize();
            if (ts.width > 0 && ts.height > 0) {
              thumbnailDataUrl = matched.thumbnail.toDataURL();
            }
            const is = matched.appIcon?.getSize();
            if (is && is.width > 0 && is.height > 0) {
              appIconDataUrl = matched.appIcon.toDataURL();
            }
            break;
          }
          await new Promise((r) => setTimeout(r, 180));
        }
      } catch {
        // optional enrichment
      }

      return {
        ok: true,
        window: {
          ...w,
          sourceId,
          thumbnailDataUrl,
          appIconDataUrl,
        },
      };
    }
  );

  ipcMain.handle(
    'openboard:sync-native-window',
    async (
      _event,
      payload: {
        hwnd?: number;
        dipRect?: { x: number; y: number; width: number; height: number };
        topmost?: boolean;
        focus?: boolean;
      }
    ) => {
      if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'Jendela utama tidak tersedia.' };
      }
      if (
        typeof payload?.hwnd !== 'number' ||
        !Number.isSafeInteger(payload.hwnd) ||
        payload.hwnd <= 0 ||
        !payload.dipRect
      ) {
        return { ok: false, error: 'Parameter sync jendela tidak valid.' };
      }

      const contentBounds = mainWindow.getContentBounds();
      const zoomFactor = mainWindow.webContents.getZoomFactor() || 1;
      const globalDipRect = {
        x: Math.round(contentBounds.x + payload.dipRect.x * zoomFactor),
        y: Math.round(contentBounds.y + payload.dipRect.y * zoomFactor),
        width: Math.max(160, Math.round(payload.dipRect.width * zoomFactor)),
        height: Math.max(120, Math.round(payload.dipRect.height * zoomFactor)),
      };
      const physicalRect = screen.dipToScreenRect(mainWindow, globalDipRect);

      const res = await winWindowBridge.syncWindow({
        hwnd: payload.hwnd,
        rect: physicalRect,
        topmost: payload.topmost ?? true,
        focus: payload.focus ?? false,
      });

      return {
        ...res,
        screenRect: physicalRect,
      };
    }
  );

  ipcMain.handle(
    'openboard:release-native-window',
    async (
      _event,
      payload: number | { hwnd?: number; pushBehindHost?: boolean }
    ) => {
      if (process.platform !== 'win32') return false;
      const hwnd =
        typeof payload === 'number'
          ? payload
          : typeof payload?.hwnd === 'number'
            ? payload.hwnd
            : 0;
      const pushBehindHost =
        typeof payload === 'number' ? true : payload?.pushBehindHost !== false;
      const behindHwnd = pushBehindHost ? getMainWindowHwnd() : 0;
      return winWindowBridge.releaseWindow(hwnd, behindHwnd);
    }
  );

  ipcMain.handle('openboard:release-all-native-windows', async () => {
    if (process.platform !== 'win32') return true;
    await winWindowBridge.releaseAllTracked();
    return true;
  });

  ipcMain.handle(
    'openboard:focus-native-window',
    async (_event, hwnd: number) => {
      if (process.platform !== 'win32') return false;
      return winWindowBridge.focusWindow(hwnd);
    }
  );

  ipcMain.handle(
    'openboard:check-native-window',
    async (_event, hwnd: number) => {
      if (process.platform !== 'win32') {
        return { ok: false, alive: false, minimized: false, title: '', foregroundHwnd: 0, openboardHwnd: 0 };
      }
      const res = await winWindowBridge.checkWindow(hwnd);
      return {
        ...res,
        openboardHwnd: getMainWindowHwnd(),
      };
    }
  );

  // High-compatibility DWM/GDI live frame grabber for a specific Windows window
  // (used as automatic seamless fallback whenever WebRTC WGC capture is unavailable, e.g. dual-GPU/RDP/headless)
  ipcMain.handle(
    'openboard:capture-desktop-window-frame',
    async (
      _event,
      payload: {
        sourceId?: string;
        hwnd?: number;
        width?: number;
        height?: number;
      }
    ) => {
      try {
        const w = Math.max(320, Math.min(1440, Math.round(payload?.width || 960)));
        const h = Math.max(200, Math.min(900, Math.round(payload?.height || 640)));
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: w, height: h },
        });
        const matched =
          (payload?.sourceId
            ? sources.find((s) => s.id === payload.sourceId)
            : undefined) ??
          (typeof payload?.hwnd === 'number' && payload.hwnd > 0
            ? sources.find(
                (s) => parseHwndFromCaptureSourceId(s.id) === payload.hwnd
              )
            : undefined);
        if (!matched) return null;
        const size = matched.thumbnail.getSize();
        if (size.width <= 0 || size.height <= 0) return null;
        return {
          dataUrl: matched.thumbnail.toDataURL(),
          width: size.width,
          height: size.height,
        };
      } catch {
        return null;
      }
    }
  );
}

async function createMainWindow(): Promise<void> {
  await ensureBackendRunning();
  const entryUrl = await resolveFrontendEntryUrl();

  mainWindow = new BrowserWindow({
    title: 'OpenBoard Studio — Desktop',
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Open external links clicked inside OpenBoard UI in the user's real OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('move', () => emitHostWindowEvent('bounds-changed'));
  mainWindow.on('resize', () => emitHostWindowEvent('bounds-changed'));
  mainWindow.on('focus', () => {
    if (blurCheckTimer) {
      clearTimeout(blurCheckTimer);
      blurCheckTimer = null;
    }
    emitHostWindowEvent('focus');
  });
  mainWindow.on('restore', () => emitHostWindowEvent('focus'));
  mainWindow.on('minimize', () => {
    void winWindowBridge.releaseAllTracked();
    emitHostWindowEvent('minimize');
  });
  mainWindow.on('hide', () => {
    void winWindowBridge.releaseAllTracked();
    emitHostWindowEvent('minimize');
  });
  mainWindow.on('blur', () => {
    const tracked = winWindowBridge.getTrackedTopmostHwnds();
    if (tracked.length === 0) return;
    if (blurCheckTimer) clearTimeout(blurCheckTimer);
    blurCheckTimer = setTimeout(() => {
      blurCheckTimer = null;
      const currentTracked = winWindowBridge.getTrackedTopmostHwnds();
      if (currentTracked.length === 0) return;
      void winWindowBridge.checkWindow(currentTracked[0]!).then((info) => {
        const obHwnd = getMainWindowHwnd();
        const fg = info.foregroundHwnd;
        const isStillOurs =
          fg === 0 || fg === obHwnd || currentTracked.includes(fg);
        if (!isStillOurs) {
          void winWindowBridge.releaseAllTracked();
          emitHostWindowEvent('blur-external');
        }
      });
    }, 140);
  });

  mainWindow.on('closed', () => {
    void winWindowBridge.releaseAllTracked();
    mainWindow = null;
  });

  await mainWindow.loadURL(entryUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(async () => {
    setupWebviewSecurityAndContextMenus();
    setupIpcHandlers();
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (blurCheckTimer) {
      clearTimeout(blurCheckTimer);
      blurCheckTimer = null;
    }
    winWindowBridge.shutdown();
    if (adBlockNotifyTimer) {
      clearTimeout(adBlockNotifyTimer);
      adBlockNotifyTimer = null;
    }
    if (staticFrontendServer) {
      staticFrontendServer.close();
      staticFrontendServer = null;
    }
    if (managedBackendProcess && !managedBackendProcess.killed) {
      managedBackendProcess.kill();
      managedBackendProcess = null;
    }
  });
}
