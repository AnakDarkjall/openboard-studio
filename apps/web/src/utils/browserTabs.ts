import type { BrowserObject, BrowserTab } from '@openboard/shared';
import { buildSearchEngineUrl } from '../store/browserPreferencesStore';

export const OPENBOARD_NEWTAB_URL = 'openboard://newtab';
export const MAX_BROWSER_TABS = 10;

export function isNewTabUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return url.trim().toLowerCase() === OPENBOARD_NEWTAB_URL;
}
export const BROWSER_ZOOM_STEPS = [
  0.5, 0.67, 0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2,
] as const;

export const MOBILE_WEBVIEW_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36';

export const ALT_GRAB_CONSOLE_PREFIX = '__OB_ALT_GRAB__:';

export function looksLikeBrowserUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed);
}

export function normalizeBrowserUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return OPENBOARD_NEWTAB_URL;
  if (isNewTabUrl(trimmed)) return OPENBOARD_NEWTAB_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function resolveNativeBrowserInput(
  input: string,
  searchUrlTemplate?: string
): string {
  const trimmed = input.trim();
  if (!trimmed) return OPENBOARD_NEWTAB_URL;
  if (isNewTabUrl(trimmed)) return OPENBOARD_NEWTAB_URL;
  if (looksLikeBrowserUrl(trimmed)) return normalizeBrowserUrl(trimmed);
  if (searchUrlTemplate) {
    return buildSearchEngineUrl(searchUrlTemplate, trimmed);
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export function extractHostLabel(rawUrl: string, fallback = 'Tab Baru'): string {
  if (isNewTabUrl(rawUrl)) return 'Tab Baru';
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./, '') || fallback;
  } catch {
    return fallback;
  }
}

export function clampBrowserPageZoom(zoom: number | undefined): number {
  if (typeof zoom !== 'number' || !Number.isFinite(zoom)) return 1;
  return Math.max(0.5, Math.min(2, Math.round(zoom * 100) / 100));
}

export function stepBrowserPageZoom(
  currentZoom: number,
  direction: 'in' | 'out'
): number {
  const clamped = clampBrowserPageZoom(currentZoom);
  if (direction === 'in') {
    for (const step of BROWSER_ZOOM_STEPS) {
      if (step > clamped + 0.005) return step;
    }
    return BROWSER_ZOOM_STEPS[BROWSER_ZOOM_STEPS.length - 1]!;
  }
  for (let i = BROWSER_ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
    const step = BROWSER_ZOOM_STEPS[i]!;
    if (step < clamped - 0.005) return step;
  }
  return BROWSER_ZOOM_STEPS[0]!;
}

/**
 * Ensures any BrowserObject (including legacy saved boards without `tabs`)
 * always resolves a valid, non-empty tab list and activeTabId.
 */
export function resolveBrowserTabs(object: Pick<BrowserObject, 'id' | 'url' | 'title' | 'tabs' | 'activeTabId'>): {
  tabs: BrowserTab[];
  activeTabId: string;
  activeTab: BrowserTab;
} {
  const fallbackUrl = object.url || 'https://www.google.com';
  const tabs: BrowserTab[] =
    object.tabs && object.tabs.length > 0
      ? object.tabs
      : [
          {
            id: `${object.id}-tab-1`,
            title: extractHostLabel(fallbackUrl, object.title || 'Google'),
            url: fallbackUrl,
          },
        ];

  const activeTab =
    tabs.find((t) => t.id === object.activeTabId) ?? tabs[0]!;

  return {
    tabs,
    activeTabId: activeTab.id,
    activeTab,
  };
}

export interface AltGrabImagePayload {
  url: string;
  alt: string;
  width: number;
  height: number;
  rect?: { x: number; y: number; width: number; height: number };
}

/**
 * Builds an idempotent script injected into Electron `<webview>` guests so
 * holding `Alt` highlights any image under the cursor and `Alt + Click`
 * instantly sends that photo to the OpenBoard canvas.
 *
 * Uses a per-webview random nonce token + `e.isTrusted` check so untrusted
 * web pages cannot forge messages.
 */
export function buildAltClickQuickGrabScript(token: string): string {
  return `(() => {
  const TOKEN = ${JSON.stringify(token)};
  window.__obAltGrabToken = TOKEN;
  if (window.__obAltGrabInstalled) return;
  window.__obAltGrabInstalled = true;

  let altHeld = false;
  let lastPoint = null;
  let overlayEl = null;
  let badgeEl = null;

  const ensureOverlay = () => {
    if (overlayEl && document.documentElement.contains(overlayEl)) return;
    overlayEl = document.createElement('div');
    overlayEl.setAttribute('data-openboard-alt-grab', '1');
    overlayEl.style.cssText =
      'position:fixed;pointer-events:none;z-index:2147483647;border:2px dashed #10b981;background:rgba(16,185,129,0.14);border-radius:8px;box-sizing:border-box;display:none;transition:all 60ms ease-out;';
    badgeEl = document.createElement('div');
    badgeEl.textContent = '⚡ Alt+Klik → Kanvas';
    badgeEl.style.cssText =
      'position:absolute;top:6px;left:6px;background:rgba(6,78,59,0.94);color:#ecfdf5;font:700 11px/1.2 system-ui,-apple-system,sans-serif;padding:4px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.3);';
    overlayEl.appendChild(badgeEl);
    (document.body || document.documentElement).appendChild(overlayEl);
  };

  const hideOverlay = () => {
    if (overlayEl) overlayEl.style.display = 'none';
  };

  const resolveImageUrl = (raw) => {
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('javascript:')) return null;
    if (trimmed.startsWith('data:image/')) return trimmed;
    try {
      const u = new URL(trimmed, window.location.href);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    } catch {}
    return null;
  };

  const findImageAtPoint = (x, y) => {
    const stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    for (const node of stack) {
      if (!node || !(node instanceof Element)) continue;
      if (node.getAttribute('data-openboard-alt-grab')) continue;
      const img =
        node.tagName === 'IMG'
          ? node
          : node.querySelector && node.children.length <= 4
            ? node.querySelector('img')
            : null;
      if (img && img.tagName === 'IMG') {
        const r = img.getBoundingClientRect();
        if (r.width >= 36 && r.height >= 36 && x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 8 && y <= r.bottom + 8) {
          const url = resolveImageUrl(img.currentSrc || img.src);
          if (url) {
            return {
              url,
              alt: (img.alt || img.title || document.title || 'Web Photo').trim().slice(0, 100),
              width: Math.round(Math.max(img.naturalWidth || 0, r.width)),
              height: Math.round(Math.max(img.naturalHeight || 0, r.height)),
              rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
            };
          }
        }
      }
      const bg = window.getComputedStyle(node).backgroundImage;
      if (bg && bg !== 'none') {
        const m = bg.match(/url\\(["']?([^"')]+)["']?\\)/i);
        if (m && m[1]) {
          const r = node.getBoundingClientRect();
          if (r.width >= 48 && r.height >= 48) {
            const url = resolveImageUrl(m[1]);
            if (url) {
              return {
                url,
                alt: (node.getAttribute('aria-label') || document.title || 'Web Photo').trim().slice(0, 100),
                width: Math.round(r.width),
                height: Math.round(r.height),
                rect: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
              };
            }
          }
        }
      }
    }
    return null;
  };

  const updateHighlight = (x, y) => {
    if (!altHeld) {
      hideOverlay();
      return;
    }
    const found = findImageAtPoint(x, y);
    if (!found) {
      hideOverlay();
      return;
    }
    ensureOverlay();
    overlayEl.style.left = found.rect.x + 'px';
    overlayEl.style.top = found.rect.y + 'px';
    overlayEl.style.width = found.rect.width + 'px';
    overlayEl.style.height = found.rect.height + 'px';
    overlayEl.style.display = 'block';
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Alt') {
      altHeld = true;
      if (lastPoint) updateHighlight(lastPoint.x, lastPoint.y);
    }
  }, true);

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Alt') {
      altHeld = false;
      hideOverlay();
    }
  }, true);

  window.addEventListener('blur', () => {
    altHeld = false;
    hideOverlay();
  });

  window.addEventListener('mousemove', (e) => {
    lastPoint = { x: e.clientX, y: e.clientY };
    if (altHeld !== e.altKey) {
      altHeld = e.altKey;
      if (!altHeld) hideOverlay();
    }
    if (altHeld) updateHighlight(e.clientX, e.clientY);
  }, true);

  window.addEventListener('click', (e) => {
    if (!e.isTrusted || !e.altKey) return;
    const found = findImageAtPoint(e.clientX, e.clientY);
    if (!found) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    ensureOverlay();
    overlayEl.style.left = found.rect.x + 'px';
    overlayEl.style.top = found.rect.y + 'px';
    overlayEl.style.width = found.rect.width + 'px';
    overlayEl.style.height = found.rect.height + 'px';
    overlayEl.style.background = 'rgba(16,185,129,0.34)';
    overlayEl.style.display = 'block';
    setTimeout(() => {
      if (overlayEl) overlayEl.style.background = 'rgba(16,185,129,0.14)';
      if (!altHeld) hideOverlay();
    }, 220);
    console.debug(${JSON.stringify(ALT_GRAB_CONSOLE_PREFIX)} + window.__obAltGrabToken + ':' + JSON.stringify(found));
  }, true);
})()`;
}

/**
 * Validates and parses a nonce-signed console message emitted by the injected
 * Alt+Click Quick-Grab script inside an Electron `<webview>`.
 */
export function parseAltGrabConsoleMessage(
  message: string,
  expectedToken: string
): AltGrabImagePayload | null {
  if (!expectedToken) return null;
  const expectedPrefix = `${ALT_GRAB_CONSOLE_PREFIX}${expectedToken}:`;
  if (!message.startsWith(expectedPrefix)) return null;

  const rawJson = message.slice(expectedPrefix.length);
  try {
    const parsed = JSON.parse(rawJson) as Partial<AltGrabImagePayload>;
    if (typeof parsed.url !== 'string' || !parsed.url.trim()) return null;
    const url = parsed.url.trim();
    if (
      !url.startsWith('http://') &&
      !url.startsWith('https://') &&
      !url.startsWith('data:image/')
    ) {
      return null;
    }
    const width =
      typeof parsed.width === 'number' && Number.isFinite(parsed.width)
        ? Math.max(32, Math.round(parsed.width))
        : 400;
    const height =
      typeof parsed.height === 'number' && Number.isFinite(parsed.height)
        ? Math.max(32, Math.round(parsed.height))
        : 300;
    const rect =
      parsed.rect &&
      typeof parsed.rect.x === 'number' &&
      typeof parsed.rect.y === 'number' &&
      typeof parsed.rect.width === 'number' &&
      typeof parsed.rect.height === 'number' &&
      parsed.rect.width >= 20 &&
      parsed.rect.height >= 20
        ? {
            x: Math.max(0, Math.round(parsed.rect.x)),
            y: Math.max(0, Math.round(parsed.rect.y)),
            width: Math.round(parsed.rect.width),
            height: Math.round(parsed.rect.height),
          }
        : undefined;

    return {
      url,
      alt:
        typeof parsed.alt === 'string' && parsed.alt.trim()
          ? parsed.alt.trim().slice(0, 100)
          : 'Web Photo',
      width,
      height,
      rect,
    };
  } catch {
    return null;
  }
}
