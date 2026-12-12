import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright-core';
import type { RawData, WebSocket } from 'ws';
import { parseCookieHeader, resolveAuthFromCookies } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';
import { validatePublicHttpUrl } from '../routes/webBrowser';

export interface ChromiumLaunchTarget {
  available: boolean;
  engine: 'custom' | 'playwright' | 'chrome' | 'msedge' | 'unavailable';
  executablePath?: string;
}

export interface LiveHoveredImageInfo {
  kind: 'img' | 'bg' | 'canvas' | 'svg';
  url: string | null;
  dataUrl?: string;
  alt: string;
  rect: { x: number; y: number; width: number; height: number };
  naturalWidth: number;
  naturalHeight: number;
}

export interface LiveExtractedImageItem {
  url: string;
  alt: string;
  width: number;
  height: number;
}

export interface LiveBrowserStatusInfo {
  available: boolean;
  engine: ChromiumLaunchTarget['engine'];
  activeSessions: number;
  maxSessions: number;
}

interface LiveSession {
  id: string;
  socket: WebSocket;
  context: BrowserContext;
  page: Page;
  cdp: CDPSession;
  width: number;
  height: number;
  mouseButtons: number;
  closed: boolean;
  idleTimer: NodeJS.Timeout | null;
  screencastActive: boolean;
  resizeTimer: NodeJS.Timeout | null;
  pendingInspecting: boolean;
}

const MAX_SESSIONS = 4;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_WIDTH = 960;
const DEFAULT_HEIGHT = 600;
const MIN_WIDTH = 360;
const MAX_WIDTH = 1440;
const MIN_HEIGHT = 260;
const MAX_HEIGHT = 1000;
const MAX_WS_BUFFERED_BYTES = 512 * 1024;

const SPECIAL_PLAYWRIGHT_KEYS = new Set([
  'Enter',
  'Backspace',
  'Delete',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
]);

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sendJson(socket: WebSocket, payload: Record<string, unknown>): void {
  if (socket.readyState === 1 /* WebSocket.OPEN */) {
    socket.send(JSON.stringify(payload));
  }
}

function sendBinaryFrame(socket: WebSocket, buf: Buffer): void {
  if (
    socket.readyState === 1 /* WebSocket.OPEN */ &&
    socket.bufferedAmount < MAX_WS_BUFFERED_BYTES
  ) {
    socket.send(buf);
  }
}

function rawDataToString(raw: RawData): string {
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (Array.isArray(raw)) return Buffer.concat(raw).toString('utf8');
  return Buffer.from(new Uint8Array(raw)).toString('utf8');
}

function getSystemBrowserCandidates(): Array<{
  engine: 'chrome' | 'msedge';
  paths: string[];
}> {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA ?? '';
    return [
      {
        engine: 'chrome',
        paths: [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          ...(localAppData
            ? [path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')]
            : []),
        ],
      },
      {
        engine: 'msedge',
        paths: [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          ...(localAppData
            ? [path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe')]
            : []),
        ],
      },
    ];
  }

  if (process.platform === 'darwin') {
    return [
      {
        engine: 'chrome',
        paths: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
      },
      {
        engine: 'msedge',
        paths: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
      },
    ];
  }

  return [
    {
      engine: 'chrome',
      paths: [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
      ],
    },
    {
      engine: 'msedge',
      paths: ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable'],
    },
  ];
}

export async function detectChromiumLaunchTarget(): Promise<ChromiumLaunchTarget> {
  const envPath = process.env.OPENBOARD_CHROMIUM_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return { available: true, engine: 'custom', executablePath: envPath };
  }

  try {
    const pw = await import('playwright-core');
    const bundledPath = pw.chromium.executablePath();
    if (bundledPath && fs.existsSync(bundledPath)) {
      return { available: true, engine: 'playwright', executablePath: bundledPath };
    }
  } catch {
    // playwright-core unavailable or bundled binary not downloaded; check system browsers
  }

  for (const candidate of getSystemBrowserCandidates()) {
    for (const p of candidate.paths) {
      if (p && fs.existsSync(p)) {
        return { available: true, engine: candidate.engine, executablePath: p };
      }
    }
  }

  return { available: false, engine: 'unavailable' };
}

/**
 * Normalizes omnibox input for Live Chromium:
 * - Valid URL or domain -> https://...
 * - Free-form search query -> https://www.google.com/search?q=...
 */
export function resolveLiveBrowserNavigationInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return 'https://www.google.com';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)
  ) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function mapMouseButtonMask(button: 'left' | 'right' | 'middle'): number {
  if (button === 'right') return 2;
  if (button === 'middle') return 4;
  return 1;
}

export class LiveBrowserManager {
  private readonly repo: BoardRepository;
  private readonly sessions = new Map<string, LiveSession>();
  private browser: Browser | null = null;
  private browserPromise: Promise<Browser> | null = null;
  private cachedTarget: ChromiumLaunchTarget | null = null;

  constructor(repo: BoardRepository) {
    this.repo = repo;
  }

  async getStatus(): Promise<LiveBrowserStatusInfo> {
    if (!this.cachedTarget) {
      this.cachedTarget = await detectChromiumLaunchTarget();
    }
    return {
      available: this.cachedTarget.available,
      engine: this.cachedTarget.engine,
      activeSessions: this.sessions.size,
      maxSessions: MAX_SESSIONS,
    };
  }

  private async ensureBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    if (this.browserPromise) {
      return this.browserPromise;
    }

    this.browserPromise = (async () => {
      const target = await detectChromiumLaunchTarget();
      this.cachedTarget = target;
      if (!target.available || !target.executablePath) {
        throw new Error(
          'Chromium/Chrome/Edge tidak ditemukan di komputer server. Install Google Chrome atau Microsoft Edge terlebih dahulu.'
        );
      }

      const pw = await import('playwright-core');
      const instance = await pw.chromium.launch({
        headless: true,
        executablePath: target.executablePath,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu-sandbox',
          '--mute-audio',
        ],
      });

      instance.on('disconnected', () => {
        this.browser = null;
        this.browserPromise = null;
      });

      this.browser = instance;
      return instance;
    })();

    try {
      return await this.browserPromise;
    } catch (err) {
      this.browserPromise = null;
      throw err;
    }
  }

  private resetIdleTimer(session: LiveSession): void {
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
    }
    session.idleTimer = setTimeout(() => {
      if (session.closed) return;
      sendJson(session.socket, {
        type: 'status',
        state: 'idle_closed',
        message: 'Sesi Live Chromium ditutup otomatis karena tidak aktif selama 10 menit.',
      });
      void this.closeSession(session.id);
    }, IDLE_TIMEOUT_MS);
  }

  private async startScreencast(session: LiveSession): Promise<void> {
    if (session.closed) return;
    try {
      if (session.screencastActive) {
        await session.cdp.send('Page.stopScreencast').catch(() => {});
        session.screencastActive = false;
      }
      await session.cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 80,
        maxWidth: session.width,
        maxHeight: session.height,
        everyNthFrame: 1,
      });
      session.screencastActive = true;
    } catch {
      // Ignore if session closed mid-start
    }
  }

  private async sendKickFrame(session: LiveSession): Promise<void> {
    if (session.closed) return;
    try {
      const shot = (await session.cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 82,
      })) as { data?: string };
      if (!session.closed && shot?.data) {
        sendBinaryFrame(session.socket, Buffer.from(shot.data, 'base64'));
      }
    } catch {
      // Ignore transient capture errors during rapid navigation
    }
  }

  private async emitPageMeta(session: LiveSession, loading?: boolean): Promise<void> {
    if (session.closed) return;
    try {
      const currentUrl = session.page.url();
      let title = '';
      try {
        title = await session.page.title();
      } catch {
        // Title unavailable mid-navigation
      }
      let canGoBack = false;
      let canGoForward = false;
      try {
        const hist = (await session.cdp.send('Page.getNavigationHistory')) as {
          currentIndex: number;
          entries: Array<{ id: number; url: string; title: string }>;
        };
        canGoBack = hist.currentIndex > 0;
        canGoForward = hist.currentIndex < hist.entries.length - 1;
      } catch {
        // Fallback false
      }
      sendJson(session.socket, {
        type: 'meta',
        url: currentUrl === 'about:blank' ? '' : currentUrl,
        title: title || currentUrl,
        canGoBack,
        canGoForward,
        loading: loading ?? false,
        viewport: { width: session.width, height: session.height },
      });
    } catch {
      // Session already closed
    }
  }

  private async navigateSession(session: LiveSession, rawInput: string): Promise<void> {
    if (session.closed) return;
    const candidate = resolveLiveBrowserNavigationInput(rawInput);
    const safe = await validatePublicHttpUrl(candidate);
    if (!safe.ok) {
      sendJson(session.socket, {
        type: 'error',
        code: safe.code,
        message: safe.message,
      });
      return;
    }

    sendJson(session.socket, {
      type: 'meta',
      url: safe.url.toString(),
      loading: true,
      viewport: { width: session.width, height: session.height },
    });

    try {
      await session.page.goto(safe.url.toString(), {
        waitUntil: 'domcontentloaded',
        timeout: 25_000,
      });
    } catch (err) {
      if (session.closed) return;
      const msg = err instanceof Error ? err.message : 'Gagal memuat halaman.';
      // Ignore benign navigation interruptions when user clicks another link rapidly
      if (!/ERR_ABORTED|interrupted by another navigation/i.test(msg)) {
        sendJson(session.socket, {
          type: 'error',
          code: 'NAVIGATION_FAILED',
          message: `Gagal memuat halaman: ${msg.slice(0, 180)}`,
        });
      }
    }

    if (!session.closed) {
      await this.emitPageMeta(session, false);
      await this.sendKickFrame(session);
    }
  }

  private async inspectImageAtPoint(
    session: LiveSession,
    x: number,
    y: number,
    options: { captureClip?: boolean } = {}
  ): Promise<LiveHoveredImageInfo | null> {
    if (session.closed) return null;
    const clampedX = Math.max(0, Math.min(session.width - 1, Math.round(x)));
    const clampedY = Math.max(0, Math.min(session.height - 1, Math.round(y)));

    try {
      const found = (await session.page.evaluate(
        ({ px, py, vw, vh }) => {
          type RectLike = { left: number; top: number; right: number; bottom: number; width: number; height: number };
          type ElLike = {
            tagName: string;
            alt?: string;
            title?: string;
            src?: string;
            currentSrc?: string;
            naturalWidth?: number;
            naturalHeight?: number;
            getBoundingClientRect: () => RectLike;
            getAttribute: (name: string) => string | null;
            querySelector?: (sel: string) => ElLike | null;
          };
          const g = globalThis as unknown as {
            location: { href: string };
            getComputedStyle: (el: ElLike) => { backgroundImage?: string };
            document: {
              title: string;
              elementsFromPoint: (x: number, y: number) => ElLike[];
            };
          };

          const extractBgUrl = (el: ElLike): string | null => {
            const bg = g.getComputedStyle(el).backgroundImage;
            if (!bg || bg === 'none') return null;
            const m = bg.match(/url\(["']?([^"')]+)["']?\)/i);
            return m?.[1] ?? null;
          };

          const clampRect = (r: RectLike) => {
            const left = Math.max(0, Math.min(vw, r.left));
            const top = Math.max(0, Math.min(vh, r.top));
            const right = Math.max(left, Math.min(vw, r.right));
            const bottom = Math.max(top, Math.min(vh, r.bottom));
            return {
              x: Math.round(left),
              y: Math.round(top),
              width: Math.round(right - left),
              height: Math.round(bottom - top),
            };
          };

          const resolveAbs = (raw: string | null | undefined): string | null => {
            if (!raw) return null;
            const trimmed = raw.trim();
            if (!trimmed || trimmed.startsWith('javascript:')) return null;
            if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:')) {
              return trimmed;
            }
            try {
              const u = new URL(trimmed, g.location.href);
              if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
            } catch {
              return null;
            }
            return null;
          };

          const elements = g.document.elementsFromPoint(px, py);
          const candidates: ElLike[] = [];
          for (const el of elements.slice(0, 12)) {
            candidates.push(el);
            if (typeof el.querySelector === 'function') {
              const nestedImg = el.querySelector('img');
              if (nestedImg) {
                const nr = nestedImg.getBoundingClientRect();
                if (px >= nr.left && px <= nr.right && py >= nr.top && py <= nr.bottom) {
                  candidates.push(nestedImg);
                }
              }
            }
          }

          const seen = new Set<ElLike>();
          for (const el of candidates) {
            if (seen.has(el)) continue;
            seen.add(el);

            if (el.tagName === 'IMG') {
              const r = el.getBoundingClientRect();
              const rect = clampRect(r);
              if (rect.width < 36 || rect.height < 36) continue;
              const url = resolveAbs(el.currentSrc || el.src);
              return {
                kind: 'img',
                url,
                alt: (el.alt || el.title || g.document.title || 'Web Photo').trim().slice(0, 100),
                rect,
                naturalWidth: el.naturalWidth || Math.round(r.width),
                naturalHeight: el.naturalHeight || Math.round(r.height),
              };
            }

            if (el.tagName === 'CANVAS') {
              const r = el.getBoundingClientRect();
              const rect = clampRect(r);
              if (rect.width < 48 || rect.height < 48) continue;
              return {
                kind: 'canvas',
                url: null,
                alt: (g.document.title || 'Web Graphic').trim().slice(0, 100),
                rect,
                naturalWidth: Math.round(r.width),
                naturalHeight: Math.round(r.height),
              };
            }

            const bgUrl = resolveAbs(extractBgUrl(el));
            if (bgUrl) {
              const r = el.getBoundingClientRect();
              const rect = clampRect(r);
              if (rect.width < 48 || rect.height < 48) continue;
              return {
                kind: 'bg',
                url: bgUrl,
                alt: (el.getAttribute('aria-label') || g.document.title || 'Web Photo')
                  .trim()
                  .slice(0, 100),
                rect,
                naturalWidth: Math.round(r.width),
                naturalHeight: Math.round(r.height),
              };
            }
          }

          return null;
        },
        { px: clampedX, py: clampedY, vw: session.width, vh: session.height }
      )) as Omit<LiveHoveredImageInfo, 'dataUrl'> | null;

      if (!found) return null;

      // Capture pixel-exact element clip when requested, when URL isn't directly importable
      // (e.g. blob:, canvas), or as an instant anti-403 fallback for hovered drag-to-canvas
      const clipArea = found.rect.width * found.rect.height;
      const needsClip =
        Boolean(options.captureClip) ||
        !found.url ||
        found.url.startsWith('blob:') ||
        found.kind === 'canvas' ||
        (clipArea >= 1600 && clipArea <= 1_000_000);

      let dataUrl: string | undefined;
      if (needsClip && found.rect.width >= 16 && found.rect.height >= 16) {
        try {
          const isPng = Boolean(options.captureClip) || found.kind === 'canvas';
          const buf = await session.page.screenshot({
            type: isPng ? 'png' : 'jpeg',
            ...(isPng ? {} : { quality: 90 }),
            clip: {
              x: found.rect.x,
              y: found.rect.y,
              width: found.rect.width,
              height: found.rect.height,
            },
          });
          dataUrl = `data:image/${isPng ? 'png' : 'jpeg'};base64,${buf.toString('base64')}`;
        } catch {
          // Keep URL-only fallback if clip fails mid-scroll
        }
      }

      return {
        ...found,
        dataUrl,
      };
    } catch {
      return null;
    }
  }

  private async extractLivePageImages(session: LiveSession): Promise<{
    url: string;
    title: string;
    images: LiveExtractedImageItem[];
  }> {
    const pageUrl = session.page.url();
    const title = (await session.page.title().catch(() => '')) || pageUrl;
    const images = await session.page.evaluate(() => {
      type RectLike = { width: number; height: number };
      type ImgLike = {
        src?: string;
        currentSrc?: string;
        alt?: string;
        title?: string;
        naturalWidth?: number;
        naturalHeight?: number;
        getBoundingClientRect: () => RectLike;
      };
      type BgElLike = {
        getBoundingClientRect: () => RectLike;
        getAttribute: (name: string) => string | null;
      };
      const g = globalThis as unknown as {
        location: { href: string };
        getComputedStyle: (el: BgElLike) => { backgroundImage?: string };
        document: {
          querySelectorAll: (sel: string) => Iterable<unknown>;
        };
      };

      const seen = new Set<string>();
      const out: Array<{ url: string; alt: string; width: number; height: number; area: number }> = [];

      const push = (rawUrl: string | null | undefined, alt: string, w: number, h: number) => {
        if (!rawUrl || w < 56 || h < 56) return;
        const trimmed = rawUrl.trim();
        if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('javascript:')) return;
        let resolved = trimmed;
        if (!trimmed.startsWith('data:image/')) {
          try {
            const u = new URL(trimmed, g.location.href);
            if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
            resolved = u.toString();
          } catch {
            return;
          }
        }
        if (seen.has(resolved)) return;
        seen.add(resolved);
        out.push({
          url: resolved,
          alt: (alt || 'Live Web Photo').trim().slice(0, 100),
          width: Math.round(w),
          height: Math.round(h),
          area: w * h,
        });
      };

      for (const rawImg of Array.from(g.document.querySelectorAll('img'))) {
        const img = rawImg as ImgLike;
        const r = img.getBoundingClientRect();
        const w = Math.max(img.naturalWidth || 0, r.width || 0);
        const h = Math.max(img.naturalHeight || 0, r.height || 0);
        if (r.width < 32 && r.height < 32) continue;
        push(img.currentSrc || img.src, img.alt || img.title || 'Web Photo', w, h);
      }

      for (const rawEl of Array.from(g.document.querySelectorAll('[style*="background"]')).slice(0, 120)) {
        const el = rawEl as BgElLike;
        const bg = g.getComputedStyle(el).backgroundImage;
        const m = bg?.match(/url\(["']?([^"')]+)["']?\)/i);
        if (!m?.[1]) continue;
        const r = el.getBoundingClientRect();
        push(m[1], el.getAttribute('aria-label') || 'Web Background Photo', r.width, r.height);
      }

      return out
        .sort((a, b) => b.area - a.area)
        .slice(0, 36)
        .map(({ url, alt, width, height }) => ({ url, alt, width, height }));
    });

    return { url: pageUrl, title, images };
  }

  private async handleClientMessage(session: LiveSession, raw: RawData): Promise<void> {
    if (session.closed) return;
    this.resetIdleTimer(session);

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawDataToString(raw)) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    if (!type) return;

    switch (type) {
      case 'navigate': {
        const rawUrl = typeof msg.url === 'string' ? msg.url : '';
        await this.navigateSession(session, rawUrl);
        return;
      }

      case 'back': {
        await session.page.goBack({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => {});
        await this.emitPageMeta(session, false);
        await this.sendKickFrame(session);
        return;
      }

      case 'forward': {
        await session.page.goForward({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => {});
        await this.emitPageMeta(session, false);
        await this.sendKickFrame(session);
        return;
      }

      case 'reload': {
        await session.page.reload({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => {});
        await this.emitPageMeta(session, false);
        await this.sendKickFrame(session);
        return;
      }

      case 'resize': {
        const nextW = clampInt(msg.width, MIN_WIDTH, MAX_WIDTH, session.width);
        const nextH = clampInt(msg.height, MIN_HEIGHT, MAX_HEIGHT, session.height);
        if (nextW === session.width && nextH === session.height) return;
        session.width = nextW;
        session.height = nextH;
        if (session.resizeTimer) clearTimeout(session.resizeTimer);
        session.resizeTimer = setTimeout(() => {
          if (session.closed) return;
          void session.page
            .setViewportSize({ width: session.width, height: session.height })
            .then(() => this.startScreencast(session))
            .then(() => this.sendKickFrame(session))
            .catch(() => {});
        }, 120);
        return;
      }

      case 'mouse': {
        const action = typeof msg.action === 'string' ? msg.action : '';
        const x = clampInt(msg.x, 0, session.width, 0);
        const y = clampInt(msg.y, 0, session.height, 0);
        const button: 'left' | 'right' | 'middle' =
          msg.button === 'right' || msg.button === 'middle' ? msg.button : 'left';
        const mask = mapMouseButtonMask(button);

        if (action === 'move') {
          await session.cdp
            .send('Input.dispatchMouseEvent', {
              type: 'mouseMoved',
              x,
              y,
              buttons: session.mouseButtons,
            })
            .catch(() => {});
        } else if (action === 'down') {
          session.mouseButtons |= mask;
          await session.cdp
            .send('Input.dispatchMouseEvent', {
              type: 'mousePressed',
              x,
              y,
              button,
              buttons: session.mouseButtons,
              clickCount: 1,
            })
            .catch(() => {});
        } else if (action === 'up') {
          session.mouseButtons &= ~mask;
          await session.cdp
            .send('Input.dispatchMouseEvent', {
              type: 'mouseReleased',
              x,
              y,
              button,
              buttons: session.mouseButtons,
              clickCount: 1,
            })
            .catch(() => {});
        } else if (action === 'dblclick') {
          await session.cdp
            .send('Input.dispatchMouseEvent', {
              type: 'mousePressed',
              x,
              y,
              button: 'left',
              buttons: 1,
              clickCount: 2,
            })
            .catch(() => {});
          await session.cdp
            .send('Input.dispatchMouseEvent', {
              type: 'mouseReleased',
              x,
              y,
              button: 'left',
              buttons: 0,
              clickCount: 2,
            })
            .catch(() => {});
        }
        return;
      }

      case 'wheel': {
        const x = clampInt(msg.x, 0, session.width, Math.round(session.width / 2));
        const y = clampInt(msg.y, 0, session.height, Math.round(session.height / 2));
        const deltaX = clampInt(msg.deltaX, -1200, 1200, 0);
        const deltaY = clampInt(msg.deltaY, -1200, 1200, 0);
        await session.cdp
          .send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x,
            y,
            deltaX,
            deltaY,
          })
          .catch(() => {});
        return;
      }

      case 'key': {
        const action = typeof msg.action === 'string' ? msg.action : 'down';
        if (action !== 'down') return;
        const key = typeof msg.key === 'string' ? msg.key : '';
        if (!key) return;
        const ctrl = Boolean(msg.ctrlKey);
        const meta = Boolean(msg.metaKey);
        const alt = Boolean(msg.altKey);
        const shift = Boolean(msg.shiftKey);

        try {
          if ((ctrl || meta) && key.length === 1) {
            const comboKey = key.toLowerCase();
            if (['a', 'c', 'x', 'z', 'y'].includes(comboKey)) {
              await session.page.keyboard.press(`Control+${comboKey}`);
            }
          } else if (!ctrl && !meta && !alt && key.length === 1) {
            await session.page.keyboard.insertText(key);
          } else if (SPECIAL_PLAYWRIGHT_KEYS.has(key)) {
            await session.page.keyboard.press(shift ? `Shift+${key}` : key);
          }
        } catch {
          // Ignore unsupported key errors
        }
        return;
      }

      case 'paste': {
        const text = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : '';
        if (text) {
          await session.page.keyboard.insertText(text).catch(() => {});
        }
        return;
      }

      case 'inspect_point': {
        if (session.pendingInspecting) return;
        session.pendingInspecting = true;
        try {
          const x = clampInt(msg.x, 0, session.width, 0);
          const y = clampInt(msg.y, 0, session.height, 0);
          const info = await this.inspectImageAtPoint(session, x, y, {
            captureClip: false,
          });
          sendJson(session.socket, {
            type: 'hover_image',
            image: info,
          });
        } finally {
          session.pendingInspecting = false;
        }
        return;
      }

      case 'grab_point': {
        const x = clampInt(msg.x, 0, session.width, 0);
        const y = clampInt(msg.y, 0, session.height, 0);
        const requestId = typeof msg.requestId === 'string' ? msg.requestId : undefined;
        const captureClip = Boolean(msg.captureClip);
        const info = await this.inspectImageAtPoint(session, x, y, {
          captureClip: captureClip || true,
        });
        sendJson(session.socket, {
          type: 'picked_image',
          requestId,
          image: info,
        });
        return;
      }

      case 'extract_live_images': {
        try {
          const result = await this.extractLivePageImages(session);
          sendJson(session.socket, {
            type: 'live_images',
            ...result,
          });
        } catch {
          sendJson(session.socket, {
            type: 'live_images',
            url: session.page.url(),
            title: '',
            images: [],
          });
        }
        return;
      }

      case 'capture_viewport': {
        const requestId = typeof msg.requestId === 'string' ? msg.requestId : undefined;
        try {
          const rawClip = msg.clip as
            | { x?: number; y?: number; width?: number; height?: number }
            | undefined;
          let clip: { x: number; y: number; width: number; height: number } | undefined;
          if (
            rawClip &&
            Number.isFinite(rawClip.width) &&
            Number.isFinite(rawClip.height) &&
            (rawClip.width ?? 0) >= 24 &&
            (rawClip.height ?? 0) >= 24
          ) {
            const cx = clampInt(rawClip.x, 0, session.width - 24, 0);
            const cy = clampInt(rawClip.y, 0, session.height - 24, 0);
            const cw = clampInt(rawClip.width, 24, session.width - cx, session.width - cx);
            const ch = clampInt(rawClip.height, 24, session.height - cy, session.height - cy);
            clip = { x: cx, y: cy, width: cw, height: ch };
          }

          const buf = await session.page.screenshot({
            type: 'png',
            ...(clip ? { clip } : {}),
          });
          const title = (await session.page.title().catch(() => '')) || 'Live Browser Capture';
          sendJson(session.socket, {
            type: 'captured_screenshot',
            requestId,
            dataUrl: `data:image/png;base64,${buf.toString('base64')}`,
            width: clip?.width ?? session.width,
            height: clip?.height ?? session.height,
            title,
            url: session.page.url(),
          });
        } catch {
          sendJson(session.socket, {
            type: 'error',
            code: 'CAPTURE_FAILED',
            message: 'Gagal mengambil tangkapan layar dari Live Chromium.',
          });
        }
        return;
      }

      case 'ping': {
        sendJson(session.socket, { type: 'pong' });
        return;
      }
    }
  }

  async closeSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session || session.closed) return;
    session.closed = true;
    this.sessions.delete(sessionId);

    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    if (session.resizeTimer) {
      clearTimeout(session.resizeTimer);
      session.resizeTimer = null;
    }

    try {
      if (session.screencastActive) {
        await session.cdp.send('Page.stopScreencast').catch(() => {});
      }
      await session.cdp.detach().catch(() => {});
    } catch {
      // Ignore detach errors
    }

    await session.context.close().catch(() => {});

    if (session.socket.readyState === 1 /* WebSocket.OPEN */) {
      session.socket.close(1000, 'Session closed');
    }
  }

  async closeAll(): Promise<void> {
    const ids = Array.from(this.sessions.keys());
    await Promise.all(ids.map((id) => this.closeSession(id)));
    if (this.browser) {
      const b = this.browser;
      this.browser = null;
      this.browserPromise = null;
      await b.close().catch(() => {});
    }
  }

  registerRoutes(app: FastifyInstance): void {
    // Lightweight capability status check for frontend UI
    app.get('/api/v1/web/live-browser/status', async (_request, reply) => {
      const status = await this.getStatus();
      return reply.send(status);
    });

    // Live interactive Chromium WebSocket session
    app.get<{
      Querystring: {
        url?: string;
        w?: string;
        h?: string;
        boardId?: string;
        share?: string;
      };
    }>('/ws/live-browser', { websocket: true }, async (socket, request) => {
      // Authenticate via session cookie OR valid board share token
      const cookies = parseCookieHeader(request.headers.cookie);
      const authCtx = await resolveAuthFromCookies(cookies, this.repo);
      let authorized = Boolean(authCtx.user);

      if (!authorized && request.query.boardId) {
        const access = await this.repo.resolveBoardAccess(
          request.query.boardId,
          null,
          request.query.share?.trim() || undefined
        );
        authorized = Boolean(access);
      }

      if (!authorized) {
        sendJson(socket, {
          type: 'error',
          code: 'UNAUTHORIZED',
          message: 'Silakan masuk terlebih dahulu untuk menggunakan Live Chromium.',
        });
        socket.close(4401, 'Unauthorized');
        return;
      }

      if (this.sessions.size >= MAX_SESSIONS) {
        sendJson(socket, {
          type: 'error',
          code: 'MAX_SESSIONS_REACHED',
          message: `Batas maksimal ${MAX_SESSIONS} jendela Live Chromium aktif tercapai. Tutup salah satu tab Live Chromium lain terlebih dahulu.`,
        });
        socket.close(4429, 'Too many live browser sessions');
        return;
      }

      const width = clampInt(request.query.w, MIN_WIDTH, MAX_WIDTH, DEFAULT_WIDTH);
      const height = clampInt(request.query.h, MIN_HEIGHT, MAX_HEIGHT, DEFAULT_HEIGHT);
      const initialUrl = request.query.url?.trim() || 'https://www.google.com';

      sendJson(socket, {
        type: 'status',
        state: 'launching',
        message: 'Menyalakan Live Chromium lokal...',
      });

      let browser: Browser;
      try {
        browser = await this.ensureBrowser();
      } catch (err) {
        sendJson(socket, {
          type: 'error',
          code: 'CHROMIUM_UNAVAILABLE',
          message:
            err instanceof Error
              ? err.message
              : 'Live Chromium tidak tersedia di server ini.',
        });
        socket.close(4503, 'Chromium unavailable');
        return;
      }

      if (socket.readyState !== 1 /* WebSocket.OPEN */) {
        return;
      }

      const sessionId = `live-${crypto.randomUUID().slice(0, 10)}`;
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
        locale: 'id-ID',
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      });

      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);

      const session: LiveSession = {
        id: sessionId,
        socket,
        context,
        page,
        cdp,
        width,
        height,
        mouseButtons: 0,
        closed: false,
        idleTimer: null,
        screencastActive: false,
        resizeTimer: null,
        pendingInspecting: false,
      };
      this.sessions.set(sessionId, session);
      this.resetIdleTimer(session);

      // Guard top-level navigations against SSRF / private IP / non-HTTP protocols
      await page.route('**/*', async (route) => {
        const req = route.request();
        const reqUrl = req.url();
        if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
          if (reqUrl !== 'about:blank') {
            const safe = await validatePublicHttpUrl(reqUrl, { skipDns: true });
            if (!safe.ok) {
              await route.abort('blockedbyclient');
              return;
            }
          }
        }
        await route.continue();
      });

      // Redirect target="_blank" popups into the same Live Chromium viewport
      context.on('page', (popup) => {
        void (async () => {
          try {
            await popup.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {});
            const popupUrl = popup.url();
            await popup.close().catch(() => {});
            if (popupUrl && popupUrl !== 'about:blank' && !session.closed) {
              await this.navigateSession(session, popupUrl);
            }
          } catch {
            await popup.close().catch(() => {});
          }
        })();
      });

      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame() && !session.closed) {
          void this.emitPageMeta(session, false);
        }
      });

      page.on('load', () => {
        if (!session.closed) {
          void this.emitPageMeta(session, false);
          void this.sendKickFrame(session);
        }
      });

      // Stream live Chromium frames as raw JPEG binary messages over WebSocket
      cdp.on('Page.screencastFrame', (event: { data: string; sessionId: number }) => {
        if (session.closed) return;
        void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
        if (event.data) {
          sendBinaryFrame(session.socket, Buffer.from(event.data, 'base64'));
        }
      });

      socket.on('message', (raw: RawData) => {
        void this.handleClientMessage(session, raw);
      });

      socket.on('close', () => {
        void this.closeSession(sessionId);
      });

      socket.on('error', () => {
        void this.closeSession(sessionId);
      });

      sendJson(socket, {
        type: 'status',
        state: 'ready',
        sessionId,
        engine: this.cachedTarget?.engine ?? 'chrome',
      });

      await this.startScreencast(session);
      await this.navigateSession(session, initialUrl);
    });
  }
}
