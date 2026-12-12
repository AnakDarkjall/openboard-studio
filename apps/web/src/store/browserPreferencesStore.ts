import { create } from 'zustand';

export const BROWSER_PREFS_STORAGE_KEY = 'openboard-studio:browser-prefs:v1';

export interface CustomSearchEngine {
  id: string;
  name: string;
  urlTemplate: string;
  icon: string;
  builtin?: boolean;
}

export interface BrowserWallpaperPreset {
  id: string;
  name: string;
  accent: string;
  previewCss: string;
  backgroundCss: string;
}

export interface GlobalBookmarkFolder {
  id: string;
  name: string;
  builtin?: boolean;
}

export interface GlobalBookmark {
  id: string;
  title: string;
  url: string;
  folderId: string;
  faviconUrl?: string;
  createdAt: string;
}

export const BUILTIN_SEARCH_ENGINES: CustomSearchEngine[] = [
  {
    id: 'google',
    name: 'Google',
    urlTemplate: 'https://www.google.com/search?q={q}',
    icon: 'G',
    builtin: true,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    urlTemplate: 'https://www.pinterest.com/search/pins/?q={q}',
    icon: 'P',
    builtin: true,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    urlTemplate: 'https://www.youtube.com/results?search_query={q}',
    icon: '▶',
    builtin: true,
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    urlTemplate: 'https://duckduckgo.com/?q={q}',
    icon: '🦆',
    builtin: true,
  },
  {
    id: 'bing',
    name: 'Bing',
    urlTemplate: 'https://www.bing.com/search?q={q}',
    icon: 'B',
    builtin: true,
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    urlTemplate: 'https://www.perplexity.ai/search?q={q}',
    icon: '✦',
    builtin: true,
  },
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    urlTemplate: 'https://en.wikipedia.org/w/index.php?search={q}',
    icon: 'W',
    builtin: true,
  },
  {
    id: 'unsplash',
    name: 'Unsplash',
    urlTemplate: 'https://unsplash.com/s/photos/{q}',
    icon: '📷',
    builtin: true,
  },
];

export const BROWSER_WALLPAPER_PRESETS: BrowserWallpaperPreset[] = [
  {
    id: 'midnight-aurora',
    name: 'Midnight Aurora',
    accent: '#38bdf8',
    previewCss:
      'radial-gradient(circle at 20% 20%, #0ea5e9 0%, transparent 50%), radial-gradient(circle at 80% 80%, #8b5cf6 0%, transparent 55%), linear-gradient(135deg, #060b19 0%, #0f172a 100%)',
    backgroundCss:
      'radial-gradient(ellipse 75% 65% at 15% 18%, rgba(14, 165, 233, 0.36) 0%, transparent 62%), radial-gradient(ellipse 65% 60% at 85% 82%, rgba(139, 92, 246, 0.34) 0%, transparent 60%), radial-gradient(ellipse 50% 45% at 52% 48%, rgba(16, 185, 129, 0.14) 0%, transparent 65%), linear-gradient(145deg, #050816 0%, #0b132b 52%, #0f172a 100%)',
  },
  {
    id: 'neon-cyber',
    name: 'Neon Cyber',
    accent: '#f43f5e',
    previewCss:
      'radial-gradient(circle at 25% 25%, #ec4899 0%, transparent 50%), radial-gradient(circle at 80% 75%, #06b6d4 0%, transparent 55%), linear-gradient(135deg, #090517 0%, #160c2e 100%)',
    backgroundCss:
      'radial-gradient(ellipse 70% 60% at 18% 22%, rgba(236, 72, 153, 0.38) 0%, transparent 62%), radial-gradient(ellipse 70% 60% at 86% 78%, rgba(6, 182, 212, 0.36) 0%, transparent 62%), linear-gradient(145deg, #070412 0%, #140b29 50%, #0a1428 100%)',
  },
  {
    id: 'sunset-glow',
    name: 'Sunset Glow',
    accent: '#f59e0b',
    previewCss:
      'radial-gradient(circle at 20% 25%, #f97316 0%, transparent 55%), radial-gradient(circle at 80% 80%, #db2777 0%, transparent 55%), linear-gradient(135deg, #1c0f13 0%, #2a1126 100%)',
    backgroundCss:
      'radial-gradient(ellipse 75% 65% at 20% 16%, rgba(249, 115, 22, 0.38) 0%, transparent 60%), radial-gradient(ellipse 68% 60% at 84% 84%, rgba(219, 39, 119, 0.36) 0%, transparent 60%), radial-gradient(ellipse 55% 40% at 55% 32%, rgba(250, 204, 21, 0.16) 0%, transparent 65%), linear-gradient(145deg, #160c14 0%, #271222 50%, #1a0f1f 100%)',
  },
  {
    id: 'ocean-mist',
    name: 'Ocean Mist',
    accent: '#14b8a6',
    previewCss:
      'radial-gradient(circle at 20% 25%, #10b981 0%, transparent 55%), radial-gradient(circle at 80% 75%, #0284c7 0%, transparent 55%), linear-gradient(135deg, #04151f 0%, #0a2536 100%)',
    backgroundCss:
      'radial-gradient(ellipse 72% 60% at 16% 24%, rgba(16, 185, 129, 0.34) 0%, transparent 60%), radial-gradient(ellipse 72% 62% at 84% 76%, rgba(2, 132, 199, 0.36) 0%, transparent 62%), linear-gradient(145deg, #03121c 0%, #082334 52%, #071929 100%)',
  },
  {
    id: 'velvet-rose',
    name: 'Velvet Rose',
    accent: '#a855f7',
    previewCss:
      'radial-gradient(circle at 30% 20%, #a855f7 0%, transparent 55%), radial-gradient(circle at 75% 80%, #e11d48 0%, transparent 55%), linear-gradient(135deg, #14081d 0%, #210d24 100%)',
    backgroundCss:
      'radial-gradient(ellipse 70% 60% at 24% 20%, rgba(168, 85, 247, 0.38) 0%, transparent 62%), radial-gradient(ellipse 68% 60% at 78% 82%, rgba(225, 29, 72, 0.32) 0%, transparent 60%), linear-gradient(145deg, #100618 0%, #1f0c24 54%, #150919 100%)',
  },
  {
    id: 'studio-matte',
    name: 'Studio Matte',
    accent: '#94a3b8',
    previewCss:
      'radial-gradient(circle at 50% 15%, rgba(148, 163, 184, 0.28) 0%, transparent 55%), linear-gradient(160deg, #0f172a 0%, #090d16 100%)',
    backgroundCss:
      'radial-gradient(ellipse 75% 45% at 50% 0%, rgba(148, 163, 184, 0.16) 0%, transparent 65%), linear-gradient(165deg, #111827 0%, #090d16 100%)',
  },
];

export const DEFAULT_BOOKMARK_FOLDERS: GlobalBookmarkFolder[] = [
  { id: 'bar', name: 'Bookmarks Bar', builtin: true },
  { id: 'ref', name: 'Referensi' },
  { id: 'ai', name: 'AI Tools' },
  { id: 'social', name: 'Sosmed' },
];

const INITIAL_TS = '2026-01-01T00:00:00.000Z';

export const DEFAULT_GLOBAL_BOOKMARKS: GlobalBookmark[] = [
  {
    id: 'bm-google',
    title: 'Google',
    url: 'https://www.google.com',
    folderId: 'bar',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-pinterest',
    title: 'Pinterest',
    url: 'https://www.pinterest.com',
    folderId: 'bar',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-youtube',
    title: 'YouTube',
    url: 'https://www.youtube.com',
    folderId: 'bar',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-dribbble',
    title: 'Dribbble',
    url: 'https://dribbble.com',
    folderId: 'bar',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-wikipedia',
    title: 'Wikipedia',
    url: 'https://en.wikipedia.org',
    folderId: 'bar',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-behance',
    title: 'Behance',
    url: 'https://www.behance.net',
    folderId: 'ref',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-unsplash',
    title: 'Unsplash',
    url: 'https://unsplash.com',
    folderId: 'ref',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-chatgpt',
    title: 'ChatGPT',
    url: 'https://chatgpt.com',
    folderId: 'ai',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-gemini',
    title: 'Gemini',
    url: 'https://gemini.google.com',
    folderId: 'ai',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-instagram',
    title: 'Instagram',
    url: 'https://www.instagram.com',
    folderId: 'social',
    createdAt: INITIAL_TS,
  },
  {
    id: 'bm-x',
    title: 'X (Twitter)',
    url: 'https://x.com',
    folderId: 'social',
    createdAt: INITIAL_TS,
  },
];

export function normalizeBookmarkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const cleanPath =
      parsed.pathname === '/' && !parsed.search && !parsed.hash
        ? ''
        : parsed.pathname;
    return `${parsed.protocol}//${parsed.host}${cleanPath}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function getBookmarkMatchKey(raw: string): string {
  const normalized = normalizeBookmarkUrl(raw);
  if (!normalized) return raw.trim().toLowerCase();
  try {
    const u = new URL(normalized);
    const host = u.host.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    return `${host}${path}${u.search}`;
  } catch {
    return normalized.toLowerCase();
  }
}

export function getFaviconUrl(rawUrl: string): string | null {
  const normalized = normalizeBookmarkUrl(rawUrl);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    return `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(
      parsed.origin
    )}`;
  } catch {
    return null;
  }
}

export function sanitizeSearchEngineTemplate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    // Validate base URL by substituting placeholder temporarily
    const probe = withProto.replace(/\{q\}|%s/gi, 'test');
    const parsed = new URL(probe);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return withProto;
  } catch {
    return null;
  }
}

export function buildSearchEngineUrl(
  engineOrTemplate: Pick<CustomSearchEngine, 'urlTemplate'> | string,
  query: string
): string {
  const template =
    typeof engineOrTemplate === 'string'
      ? engineOrTemplate
      : engineOrTemplate.urlTemplate;
  const encoded = encodeURIComponent(query.trim());
  const safeTemplate =
    sanitizeSearchEngineTemplate(template) ??
    'https://www.google.com/search?q={q}';

  if (/\{q\}|%s/i.test(safeTemplate)) {
    return safeTemplate.replace(/\{q\}|%s/gi, encoded);
  }
  const sep = safeTemplate.includes('?') ? '&' : '?';
  return `${safeTemplate}${sep}q=${encoded}`;
}

/**
 * Parses standard Chrome / Edge / Firefox exported Netscape `bookmarks.html`
 * into folder names and sanitized http(s) bookmark records.
 */
export function parseChromeBookmarksHtml(html: string): {
  folders: string[];
  bookmarks: Array<{ title: string; url: string; folderName: string }>;
} {
  const foldersSet = new Set<string>();
  const bookmarks: Array<{ title: string; url: string; folderName: string }> = [];
  const seenKeys = new Set<string>();

  const decodeEntities = (value: string) =>
    value
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .trim();

  // Lightweight stack parser over <H3>, <A>, </DL> tokens so it works identically in DOM & Node/Vitest
  const tokenRegex =
    /<(h3)\b[^>]*>([\s\S]*?)<\/h3>|<(a)\b([^>]*)>([\s\S]*?)<\/a>|(<\/dl>)/gi;

  const folderStack: string[] = [];
  let pendingFolder: string | null = null;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[1]) {
      // <H3>Folder Name</H3>
      const rawName = decodeEntities(match[2] ?? '').slice(0, 48);
      if (rawName) {
        const lower = rawName.toLowerCase();
        const isRootBar =
          lower === 'bookmarks bar' ||
          lower === 'bookmarks' ||
          lower === 'favorites bar' ||
          lower === 'other bookmarks' ||
          lower === 'toolbar';
        const effective = isRootBar ? 'Bookmarks Bar' : rawName;
        pendingFolder = effective;
        if (effective !== 'Bookmarks Bar') {
          foldersSet.add(effective);
        }
        folderStack.push(effective);
      }
    } else if (match[3]) {
      // <A HREF="...">Title</A>
      const attrs = match[4] ?? '';
      const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rawHref = decodeEntities(
        hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? ''
      );
      const normalized = normalizeBookmarkUrl(rawHref);
      if (!normalized) continue;
      const key = getBookmarkMatchKey(normalized);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const rawTitle = decodeEntities((match[5] ?? '').replace(/<[^>]+>/g, ''));
      let fallbackTitle = normalized;
      try {
        fallbackTitle = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        // keep normalized
      }
      const title = (rawTitle || fallbackTitle).slice(0, 64);
      const folderName =
        folderStack[folderStack.length - 1] ?? pendingFolder ?? 'Bookmarks Bar';

      bookmarks.push({ title, url: normalized, folderName });
      if (bookmarks.length >= 500) break;
    } else if (match[6]) {
      // </DL> closes current folder
      if (folderStack.length > 0) {
        folderStack.pop();
      }
      pendingFolder = null;
    }
  }

  return {
    folders: Array.from(foldersSet),
    bookmarks,
  };
}

export function exportChromeBookmarksHtml(
  folders: GlobalBookmarkFolder[],
  bookmarks: GlobalBookmark[]
): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>OpenBoard Studio Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];

  const barItems = bookmarks.filter((b) => b.folderId === 'bar');
  lines.push('  <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks Bar</H3>');
  lines.push('  <DL><p>');
  for (const item of barItems) {
    lines.push(`    <DT><A HREF="${esc(item.url)}">${esc(item.title)}</A>`);
  }
  lines.push('  </DL><p>');

  for (const folder of folders) {
    if (folder.id === 'bar') continue;
    const items = bookmarks.filter((b) => b.folderId === folder.id);
    lines.push(`  <DT><H3>${esc(folder.name)}</H3>`);
    lines.push('  <DL><p>');
    for (const item of items) {
      lines.push(`    <DT><A HREF="${esc(item.url)}">${esc(item.title)}</A>`);
    }
    lines.push('  </DL><p>');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

interface PersistedBrowserPrefs {
  searchEngines: CustomSearchEngine[];
  defaultSearchEngineId: string;
  wallpaperMode: 'preset' | 'custom';
  wallpaperPresetId: string;
  customWallpaperSrc: string | null;
  wallpaperBlur: number;
  wallpaperDim: number;
  bookmarkFolders: GlobalBookmarkFolder[];
  bookmarks: GlobalBookmark[];
  showBookmarksBar: boolean;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildDefaultPersistedPrefs(): PersistedBrowserPrefs {
  return {
    searchEngines: BUILTIN_SEARCH_ENGINES.map((e) => ({ ...e })),
    defaultSearchEngineId: 'google',
    wallpaperMode: 'preset',
    wallpaperPresetId: 'midnight-aurora',
    customWallpaperSrc: null,
    wallpaperBlur: 2,
    wallpaperDim: 0.32,
    bookmarkFolders: DEFAULT_BOOKMARK_FOLDERS.map((f) => ({ ...f })),
    bookmarks: DEFAULT_GLOBAL_BOOKMARKS.map((b) => ({ ...b })),
    showBookmarksBar: true,
  };
}

function loadPersistedPrefs(): PersistedBrowserPrefs {
  const defaults = buildDefaultPersistedPrefs();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(BROWSER_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedBrowserPrefs>;

    // Ensure all built-ins remain available alongside user custom engines
    const loadedEngines = Array.isArray(parsed.searchEngines)
      ? parsed.searchEngines.filter(
          (e): e is CustomSearchEngine =>
            Boolean(e) &&
            typeof e.id === 'string' &&
            typeof e.name === 'string' &&
            typeof e.urlTemplate === 'string'
        )
      : [];
    const customEngines = loadedEngines.filter(
      (e) => !BUILTIN_SEARCH_ENGINES.some((b) => b.id === e.id)
    );
    const mergedEngines = [
      ...BUILTIN_SEARCH_ENGINES.map((e) => ({ ...e })),
      ...customEngines,
    ];

    const defaultSearchEngineId =
      typeof parsed.defaultSearchEngineId === 'string' &&
      mergedEngines.some((e) => e.id === parsed.defaultSearchEngineId)
        ? parsed.defaultSearchEngineId
        : 'google';

    const loadedFolders = Array.isArray(parsed.bookmarkFolders)
      ? parsed.bookmarkFolders.filter(
          (f): f is GlobalBookmarkFolder =>
            Boolean(f) && typeof f.id === 'string' && typeof f.name === 'string'
        )
      : defaults.bookmarkFolders;
    const hasBar = loadedFolders.some((f) => f.id === 'bar');
    const bookmarkFolders = hasBar
      ? loadedFolders
      : [{ id: 'bar', name: 'Bookmarks Bar', builtin: true }, ...loadedFolders];

    const folderIdSet = new Set(bookmarkFolders.map((f) => f.id));
    const bookmarks = Array.isArray(parsed.bookmarks)
      ? parsed.bookmarks
          .filter(
            (b): b is GlobalBookmark =>
              Boolean(b) &&
              typeof b.id === 'string' &&
              typeof b.title === 'string' &&
              typeof b.url === 'string'
          )
          .map((b) => ({
            ...b,
            folderId: folderIdSet.has(b.folderId) ? b.folderId : 'bar',
          }))
      : defaults.bookmarks;

    const customWallpaperSrc =
      typeof parsed.customWallpaperSrc === 'string' && parsed.customWallpaperSrc.length > 0
        ? parsed.customWallpaperSrc
        : null;
    const wallpaperMode =
      parsed.wallpaperMode === 'custom' && customWallpaperSrc ? 'custom' : 'preset';
    const wallpaperPresetId =
      typeof parsed.wallpaperPresetId === 'string' &&
      BROWSER_WALLPAPER_PRESETS.some((p) => p.id === parsed.wallpaperPresetId)
        ? parsed.wallpaperPresetId
        : defaults.wallpaperPresetId;

    return {
      searchEngines: mergedEngines,
      defaultSearchEngineId,
      wallpaperMode,
      wallpaperPresetId,
      customWallpaperSrc,
      wallpaperBlur:
        typeof parsed.wallpaperBlur === 'number'
          ? Math.max(0, Math.min(16, parsed.wallpaperBlur))
          : defaults.wallpaperBlur,
      wallpaperDim:
        typeof parsed.wallpaperDim === 'number'
          ? Math.max(0, Math.min(0.75, parsed.wallpaperDim))
          : defaults.wallpaperDim,
      bookmarkFolders,
      bookmarks,
      showBookmarksBar:
        typeof parsed.showBookmarksBar === 'boolean'
          ? parsed.showBookmarksBar
          : true,
    };
  } catch {
    return defaults;
  }
}

function persistPrefs(state: PersistedBrowserPrefs): boolean {
  if (typeof window === 'undefined') return true;
  try {
    window.localStorage.setItem(BROWSER_PREFS_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export interface BrowserPreferencesState extends PersistedBrowserPrefs {
  setDefaultSearchEngine: (engineId: string) => void;
  addSearchEngine: (input: {
    name: string;
    urlTemplate: string;
    icon?: string;
    makeDefault?: boolean;
  }) => CustomSearchEngine | null;
  removeSearchEngine: (engineId: string) => void;

  setWallpaperPreset: (presetId: string) => void;
  setCustomWallpaper: (src: string) => boolean;
  clearCustomWallpaper: () => void;
  updateWallpaperTuning: (patch: { blur?: number; dim?: number }) => void;

  setShowBookmarksBar: (show: boolean) => void;
  addBookmark: (input: {
    title: string;
    url: string;
    folderId?: string;
  }) => GlobalBookmark | null;
  updateBookmark: (
    id: string,
    patch: Partial<Pick<GlobalBookmark, 'title' | 'url' | 'folderId'>>
  ) => void;
  removeBookmark: (id: string) => void;
  removeBookmarkByUrl: (url: string) => void;
  addFolder: (name: string) => GlobalBookmarkFolder | null;
  renameFolder: (id: string, name: string) => void;
  removeFolder: (id: string) => void;
  importBookmarksBatch: (payload: {
    folders?: Array<{ name: string }>;
    bookmarks: Array<{ title: string; url: string; folderName?: string; folderId?: string }>;
  }) => { addedCount: number; skippedCount: number; foldersCreated: number };
  resetToDefaults: () => void;
}

function extractPersisted(s: BrowserPreferencesState): PersistedBrowserPrefs {
  return {
    searchEngines: s.searchEngines,
    defaultSearchEngineId: s.defaultSearchEngineId,
    wallpaperMode: s.wallpaperMode,
    wallpaperPresetId: s.wallpaperPresetId,
    customWallpaperSrc: s.customWallpaperSrc,
    wallpaperBlur: s.wallpaperBlur,
    wallpaperDim: s.wallpaperDim,
    bookmarkFolders: s.bookmarkFolders,
    bookmarks: s.bookmarks,
    showBookmarksBar: s.showBookmarksBar,
  };
}

export const useBrowserPreferencesStore = create<BrowserPreferencesState>(
  (set, get) => ({
    ...loadPersistedPrefs(),

    setDefaultSearchEngine: (engineId) => {
      const state = get();
      if (!state.searchEngines.some((e) => e.id === engineId)) return;
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        defaultSearchEngineId: engineId,
      };
      set(next);
      persistPrefs(next);
    },

    addSearchEngine: ({ name, urlTemplate, icon, makeDefault }) => {
      const cleanName = name.trim().slice(0, 32);
      const safeTemplate = sanitizeSearchEngineTemplate(urlTemplate);
      if (!cleanName || !safeTemplate) return null;

      const engine: CustomSearchEngine = {
        id: createId('eng'),
        name: cleanName,
        urlTemplate: safeTemplate,
        icon: (icon?.trim() || cleanName.charAt(0).toUpperCase() || '🔎').slice(0, 4),
        builtin: false,
      };
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        searchEngines: [...state.searchEngines, engine],
        defaultSearchEngineId: makeDefault ? engine.id : state.defaultSearchEngineId,
      };
      set(next);
      persistPrefs(next);
      return engine;
    },

    removeSearchEngine: (engineId) => {
      const state = get();
      const target = state.searchEngines.find((e) => e.id === engineId);
      if (!target || target.builtin) return;
      const searchEngines = state.searchEngines.filter((e) => e.id !== engineId);
      const defaultSearchEngineId =
        state.defaultSearchEngineId === engineId ? 'google' : state.defaultSearchEngineId;
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        searchEngines,
        defaultSearchEngineId,
      };
      set(next);
      persistPrefs(next);
    },

    setWallpaperPreset: (presetId) => {
      if (!BROWSER_WALLPAPER_PRESETS.some((p) => p.id === presetId)) return;
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        wallpaperMode: 'preset',
        wallpaperPresetId: presetId,
      };
      set(next);
      persistPrefs(next);
    },

    setCustomWallpaper: (src) => {
      const trimmed = src.trim();
      if (!trimmed) return false;
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        wallpaperMode: 'custom',
        customWallpaperSrc: trimmed,
      };
      const saved = persistPrefs(next);
      set(next);
      return saved;
    },

    clearCustomWallpaper: () => {
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        wallpaperMode: 'preset',
        customWallpaperSrc: null,
      };
      set(next);
      persistPrefs(next);
    },

    updateWallpaperTuning: ({ blur, dim }) => {
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        wallpaperBlur:
          typeof blur === 'number'
            ? Math.max(0, Math.min(16, blur))
            : state.wallpaperBlur,
        wallpaperDim:
          typeof dim === 'number'
            ? Math.max(0, Math.min(0.75, dim))
            : state.wallpaperDim,
      };
      set(next);
      persistPrefs(next);
    },

    setShowBookmarksBar: (show) => {
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        showBookmarksBar: show,
      };
      set(next);
      persistPrefs(next);
    },

    addBookmark: ({ title, url, folderId }) => {
      const normalized = normalizeBookmarkUrl(url);
      if (!normalized) return null;
      const state = get();
      const targetFolder =
        folderId && state.bookmarkFolders.some((f) => f.id === folderId)
          ? folderId
          : 'bar';
      let cleanTitle = title.trim().slice(0, 64);
      if (!cleanTitle) {
        try {
          cleanTitle = new URL(normalized).hostname.replace(/^www\./, '');
        } catch {
          cleanTitle = normalized;
        }
      }

      const matchKey = getBookmarkMatchKey(normalized);
      const existing = state.bookmarks.find(
        (b) => getBookmarkMatchKey(b.url) === matchKey
      );
      if (existing) {
        const updated: GlobalBookmark = {
          ...existing,
          title: cleanTitle,
          url: normalized,
          folderId: targetFolder,
        };
        const next: PersistedBrowserPrefs = {
          ...extractPersisted(state),
          bookmarks: state.bookmarks.map((b) =>
            b.id === existing.id ? updated : b
          ),
        };
        set(next);
        persistPrefs(next);
        return updated;
      }

      const created: GlobalBookmark = {
        id: createId('bm'),
        title: cleanTitle,
        url: normalized,
        folderId: targetFolder,
        faviconUrl: getFaviconUrl(normalized) ?? undefined,
        createdAt: new Date().toISOString(),
      };
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarks: [...state.bookmarks, created],
      };
      set(next);
      persistPrefs(next);
      return created;
    },

    updateBookmark: (id, patch) => {
      const state = get();
      const existing = state.bookmarks.find((b) => b.id === id);
      if (!existing) return;
      const nextUrl = patch.url
        ? normalizeBookmarkUrl(patch.url) ?? existing.url
        : existing.url;
      const nextFolder =
        patch.folderId && state.bookmarkFolders.some((f) => f.id === patch.folderId)
          ? patch.folderId
          : existing.folderId;
      const nextTitle =
        typeof patch.title === 'string' && patch.title.trim()
          ? patch.title.trim().slice(0, 64)
          : existing.title;

      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarks: state.bookmarks.map((b) =>
          b.id === id
            ? {
                ...b,
                title: nextTitle,
                url: nextUrl,
                folderId: nextFolder,
                faviconUrl: getFaviconUrl(nextUrl) ?? b.faviconUrl,
              }
            : b
        ),
      };
      set(next);
      persistPrefs(next);
    },

    removeBookmark: (id) => {
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarks: state.bookmarks.filter((b) => b.id !== id),
      };
      set(next);
      persistPrefs(next);
    },

    removeBookmarkByUrl: (url) => {
      const key = getBookmarkMatchKey(url);
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarks: state.bookmarks.filter(
          (b) => getBookmarkMatchKey(b.url) !== key
        ),
      };
      set(next);
      persistPrefs(next);
    },

    addFolder: (name) => {
      const cleanName = name.trim().slice(0, 36);
      if (!cleanName) return null;
      const state = get();
      const existing = state.bookmarkFolders.find(
        (f) => f.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) return existing;
      const created: GlobalBookmarkFolder = {
        id: createId('fld'),
        name: cleanName,
      };
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarkFolders: [...state.bookmarkFolders, created],
      };
      set(next);
      persistPrefs(next);
      return created;
    },

    renameFolder: (id, name) => {
      const cleanName = name.trim().slice(0, 36);
      if (!cleanName || id === 'bar') return;
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarkFolders: state.bookmarkFolders.map((f) =>
          f.id === id ? { ...f, name: cleanName } : f
        ),
      };
      set(next);
      persistPrefs(next);
    },

    removeFolder: (id) => {
      if (id === 'bar') return;
      const state = get();
      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarkFolders: state.bookmarkFolders.filter((f) => f.id !== id),
        bookmarks: state.bookmarks.map((b) =>
          b.folderId === id ? { ...b, folderId: 'bar' } : b
        ),
      };
      set(next);
      persistPrefs(next);
    },

    importBookmarksBatch: ({ folders = [], bookmarks }) => {
      const state = get();
      const nextFolders = [...state.bookmarkFolders];
      let foldersCreated = 0;

      const resolveFolderId = (name?: string, explicitId?: string): string => {
        if (explicitId && nextFolders.some((f) => f.id === explicitId)) {
          return explicitId;
        }
        const clean = name?.trim().slice(0, 36);
        if (
          !clean ||
          clean.toLowerCase() === 'bookmarks bar' ||
          clean.toLowerCase() === 'favorites bar'
        ) {
          return 'bar';
        }
        const existing = nextFolders.find(
          (f) => f.name.toLowerCase() === clean.toLowerCase()
        );
        if (existing) return existing.id;
        const created: GlobalBookmarkFolder = {
          id: createId('fld'),
          name: clean,
        };
        nextFolders.push(created);
        foldersCreated += 1;
        return created.id;
      };

      for (const f of folders) {
        resolveFolderId(f.name);
      }

      const existingKeys = new Set(
        state.bookmarks.map((b) => getBookmarkMatchKey(b.url))
      );
      const nextBookmarks = [...state.bookmarks];
      let addedCount = 0;
      let skippedCount = 0;
      const now = new Date().toISOString();

      for (const item of bookmarks) {
        const normalized = normalizeBookmarkUrl(item.url);
        if (!normalized) {
          skippedCount += 1;
          continue;
        }
        const key = getBookmarkMatchKey(normalized);
        if (existingKeys.has(key)) {
          skippedCount += 1;
          continue;
        }
        existingKeys.add(key);
        const folderId = resolveFolderId(item.folderName, item.folderId);
        let title = (item.title || '').trim().slice(0, 64);
        if (!title) {
          try {
            title = new URL(normalized).hostname.replace(/^www\./, '');
          } catch {
            title = normalized;
          }
        }
        nextBookmarks.push({
          id: createId('bm'),
          title,
          url: normalized,
          folderId,
          faviconUrl: getFaviconUrl(normalized) ?? undefined,
          createdAt: now,
        });
        addedCount += 1;
      }

      const next: PersistedBrowserPrefs = {
        ...extractPersisted(state),
        bookmarkFolders: nextFolders,
        bookmarks: nextBookmarks,
      };
      set(next);
      persistPrefs(next);
      return { addedCount, skippedCount, foldersCreated };
    },

    resetToDefaults: () => {
      const next = buildDefaultPersistedPrefs();
      set(next);
      persistPrefs(next);
    },
  })
);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (ev) => {
    if (ev.key === BROWSER_PREFS_STORAGE_KEY) {
      useBrowserPreferencesStore.setState(loadPersistedPrefs());
    }
  });
}
