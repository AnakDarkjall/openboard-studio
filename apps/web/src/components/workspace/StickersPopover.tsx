import { screenToWorld, type ImageObject } from '@openboard/shared';
import {
  Film,
  Link2,
  Loader2,
  PenTool,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../api/client';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useCollaborationStore } from '../../store/collaborationStore';
import {
  useCustomDoodleStore,
  type CustomDoodleRecord,
} from '../../store/customDoodleStore';
import {
  useCustomStickerStore,
  type CustomStickerRecord,
  type GiphyMediaType,
  type GiphyRating,
} from '../../store/customStickerStore';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import {
  BUILTIN_DOODLES,
  DOODLE_INK_PALETTE,
  doodleToSvgDataUrl,
  type DoodleCategory,
} from '../../utils/doodleCatalog';
import {
  BUILTIN_ANIMATED_GIFS,
  BUILTIN_STICKERS,
  EMOJI_CATALOG,
  emojiToSvgDataUrl,
  isAnimatedImageUrl,
  type EmojiItem,
} from '../../utils/stickerCatalog';
import { dataUrlToFile } from '../../utils/stickerProcessor';
import { createObjectId } from '../../utils/templateObjects';
import { CustomDoodleModal } from './CustomDoodleModal';
import { CustomStickerModal } from './CustomStickerModal';

interface StickersPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  canEdit: boolean;
}

type StickerTab = 'all' | 'stickers' | 'doodles' | 'emojis' | 'gifs';

interface GiphyResult {
  id: string;
  title: string;
  previewUrl: string;
  fullUrl: string;
  width: number;
  height: number;
}

interface GiphyPageData {
  items: GiphyResult[];
  totalCount: number;
  fetchedAt: number;
}

const GIPHY_PAGE_SIZE = 24;
const GIPHY_CACHE_TTL_MS = 10 * 60 * 1000;
const GIPHY_CACHE_MAX_ENTRIES = 50;
const giphyPageCache = new Map<string, GiphyPageData>();

export function clearGiphyCache(): void {
  giphyPageCache.clear();
}

const GIPHY_CATEGORIES = [
  { id: 'trending', label: '🔥 Trending', query: '' },
  { id: 'reactions', label: '😂 Reactions', query: 'reaction' },
  { id: 'memes', label: '😎 Memes', query: 'meme' },
  { id: 'work', label: '💻 Work', query: 'work office coding' },
  { id: 'celebrate', label: '🎉 Celebrate', query: 'celebration party' },
  { id: 'cute', label: '🐱 Cute', query: 'cute cat dog' },
  { id: 'thumbs', label: '👍 Agree', query: 'thumbs up yes' },
] as const;

type GiphyCategoryId = (typeof GIPHY_CATEGORIES)[number]['id'];

async function fetchGiphyPage(params: {
  apiKey: string;
  mediaType: GiphyMediaType;
  rating: GiphyRating;
  searchQuery: string;
  offset: number;
}): Promise<{ items: GiphyResult[]; totalCount: number }> {
  const cleanKey = params.apiKey.trim();
  const cleanQuery = params.searchQuery.trim();
  const cacheKey = `${cleanKey.slice(-6)}|${params.mediaType}|${params.rating}|${cleanQuery.toLowerCase()}|${params.offset}`;
  const cached = giphyPageCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < GIPHY_CACHE_TTL_MS) {
    return { items: cached.items, totalCount: cached.totalCount };
  }

  const base = `https://api.giphy.com/v1/${params.mediaType}`;
  const endpoint = cleanQuery
    ? `${base}/search?api_key=${encodeURIComponent(cleanKey)}&q=${encodeURIComponent(cleanQuery)}&limit=${GIPHY_PAGE_SIZE}&offset=${params.offset}&rating=${params.rating}`
    : `${base}/trending?api_key=${encodeURIComponent(cleanKey)}&limit=${GIPHY_PAGE_SIZE}&offset=${params.offset}&rating=${params.rating}`;

  const res = await fetch(endpoint);
  if (res.status === 401 || res.status === 403) {
    throw new Error('API key GIPHY tidak valid. Cek kembali di GIPHY Developers.');
  }
  if (res.status === 429) {
    throw new Error('Batas kuota per jam GIPHY Beta Key tercapai. Tunggu sebentar lalu coba lagi.');
  }
  if (!res.ok) {
    throw new Error(`Gagal memuat GIF dari GIPHY (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as {
    data?: Array<{
      id: string;
      title: string;
      images?: {
        fixed_width_small?: { url: string; width: string; height: string };
        fixed_width?: { url: string; width: string; height: string };
      };
    }>;
    pagination?: {
      total_count?: number;
      count?: number;
      offset?: number;
    };
  };

  const items: GiphyResult[] = (json.data ?? [])
    .map((item) => {
      const full = item.images?.fixed_width;
      const preview = item.images?.fixed_width_small ?? full;
      if (!full?.url || !preview?.url) return null;
      return {
        id: item.id,
        title: item.title || 'GIF',
        previewUrl: preview.url,
        fullUrl: full.url,
        width: Math.max(120, Math.min(260, Number(full.width) || 200)),
        height: Math.max(90, Math.min(260, Number(full.height) || 160)),
      };
    })
    .filter((x): x is GiphyResult => Boolean(x));

  const totalCount =
    typeof json.pagination?.total_count === 'number'
      ? json.pagination.total_count
      : params.offset + items.length;

  if (giphyPageCache.size >= GIPHY_CACHE_MAX_ENTRIES) {
    const oldestKey = giphyPageCache.keys().next().value;
    if (oldestKey) giphyPageCache.delete(oldestKey);
  }
  giphyPageCache.set(cacheKey, { items, totalCount, fetchedAt: Date.now() });

  return { items, totalCount };
}

let stickerStagger = 0;

export const StickersPopover: React.FC<StickersPopoverProps> = ({
  isOpen,
  onClose,
  canEdit,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const gifFileInputRef = useRef<HTMLInputElement | null>(null);

  const boardId = useBoardDocumentStore((s) => s.boardId);
  const addObject = useBoardDocumentStore((s) => s.addObject);
  const viewport = useCanvasStore((s) => s.viewport);
  const stageSize = useCanvasStore((s) => s.stageSize);
  const settings = useCanvasStore((s) => s.settings);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const shareToken = useCollaborationStore((s) => s.shareToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const customStickers = useCustomStickerStore((s) => s.stickers);
  const removeCustomSticker = useCustomStickerStore(
    (s) => s.removeCustomSticker
  );
  const customDoodles = useCustomDoodleStore((s) => s.doodles);
  const removeCustomDoodle = useCustomDoodleStore((s) => s.removeCustomDoodle);
  const giphyApiKey = useCustomStickerStore((s) => s.giphyApiKey);
  const setGiphyApiKey = useCustomStickerStore((s) => s.setGiphyApiKey);
  const giphyRating = useCustomStickerStore((s) => s.giphyRating);
  const setGiphyRating = useCustomStickerStore((s) => s.setGiphyRating);
  const giphyMediaType = useCustomStickerStore((s) => s.giphyMediaType);
  const setGiphyMediaType = useCustomStickerStore((s) => s.setGiphyMediaType);

  const [tab, setTab] = useState<StickerTab>('all');
  const [query, setQuery] = useState('');
  const [emojiCategory, setEmojiCategory] = useState<
    'all' | EmojiItem['category']
  >('all');
  const [doodleCategory, setDoodleCategory] = useState<'all' | DoodleCategory>(
    'all'
  );
  const [doodleInkColor, setDoodleInkColor] = useState('#0f172a');
  const [makerOpen, setMakerOpen] = useState(false);
  const [doodleMakerOpen, setDoodleMakerOpen] = useState(false);

  // GIF URL & Optional Live GIPHY Search (with pagination, cache, rating & Stickers mode)
  const [gifUrlInput, setGifUrlInput] = useState('');
  const [giphySettingsOpen, setGiphySettingsOpen] = useState(false);
  const [giphyCategory, setGiphyCategory] = useState<GiphyCategoryId>('trending');
  const [giphyResults, setGiphyResults] = useState<GiphyResult[]>([]);
  const [giphyTotalCount, setGiphyTotalCount] = useState(0);
  const [isLoadingGiphy, setIsLoadingGiphy] = useState(false);
  const [isLoadingMoreGiphy, setIsLoadingMoreGiphy] = useState(false);
  const [giphyError, setGiphyError] = useState<string | null>(null);

  // Close popover on Escape / click outside (paused while a creator modal is open)
  useEffect(() => {
    if (!isOpen || makerOpen || doodleMakerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !target.closest('[data-testid="stickers-menu-trigger"]')
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [isOpen, makerOpen, doodleMakerOpen, onClose]);

  const activeCategoryDef =
    GIPHY_CATEGORIES.find((c) => c.id === giphyCategory) ?? GIPHY_CATEGORIES[0];
  const effectiveGiphyQuery = query.trim() || activeCategoryDef.query;

  // Optional live GIPHY search (24 items/page + 10-min cache + GIFs/Stickers + rating)
  useEffect(() => {
    if (!isOpen || !giphyApiKey.trim() || (tab !== 'gifs' && tab !== 'all')) {
      if (!giphyApiKey.trim()) {
        setGiphyResults([]);
        setGiphyTotalCount(0);
        setGiphyError(null);
      }
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsLoadingGiphy(true);
      setGiphyError(null);
      try {
        const page = await fetchGiphyPage({
          apiKey: giphyApiKey,
          mediaType: giphyMediaType,
          rating: giphyRating,
          searchQuery: effectiveGiphyQuery,
          offset: 0,
        });
        if (cancelled) return;
        setGiphyResults(page.items);
        setGiphyTotalCount(page.totalCount);
      } catch (err) {
        if (!cancelled) {
          setGiphyResults([]);
          setGiphyTotalCount(0);
          setGiphyError(
            err instanceof Error ? err.message : 'Gagal memuat GIF dari GIPHY.'
          );
        }
      } finally {
        if (!cancelled) setIsLoadingGiphy(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, giphyApiKey, effectiveGiphyQuery, giphyMediaType, giphyRating, tab]);

  const giphyHasMore =
    Boolean(giphyApiKey.trim()) &&
    giphyResults.length > 0 &&
    giphyResults.length < giphyTotalCount;

  const handleLoadMoreGiphy = async () => {
    if (!giphyApiKey.trim() || isLoadingMoreGiphy || !giphyHasMore) return;
    setIsLoadingMoreGiphy(true);
    setGiphyError(null);
    try {
      const page = await fetchGiphyPage({
        apiKey: giphyApiKey,
        mediaType: giphyMediaType,
        rating: giphyRating,
        searchQuery: effectiveGiphyQuery,
        offset: giphyResults.length,
      });
      setGiphyResults((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...prev];
        for (const item of page.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setGiphyTotalCount(page.totalCount);
    } catch (err) {
      setGiphyError(
        err instanceof Error ? err.message : 'Gagal memuat halaman berikutnya.'
      );
    } finally {
      setIsLoadingMoreGiphy(false);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredCustomStickers = useMemo(() => {
    if (!normalizedQuery) return customStickers;
    return customStickers.filter((s) =>
      s.name.toLowerCase().includes(normalizedQuery)
    );
  }, [customStickers, normalizedQuery]);

  const filteredBuiltinStickers = useMemo(() => {
    if (!normalizedQuery) return BUILTIN_STICKERS;
    return BUILTIN_STICKERS.filter(
      (s) =>
        s.name.toLowerCase().includes(normalizedQuery) ||
        s.keywords.some((k) => k.includes(normalizedQuery))
    );
  }, [normalizedQuery]);

  const filteredEmojis = useMemo(() => {
    return EMOJI_CATALOG.filter((e) => {
      if (emojiCategory !== 'all' && e.category !== emojiCategory) return false;
      if (!normalizedQuery) return true;
      return (
        e.name.toLowerCase().includes(normalizedQuery) ||
        e.emoji.includes(normalizedQuery) ||
        e.keywords.some((k) => k.includes(normalizedQuery))
      );
    });
  }, [emojiCategory, normalizedQuery]);

  const filteredCustomDoodles = useMemo(() => {
    if (!normalizedQuery) return customDoodles;
    return customDoodles.filter((d) =>
      d.name.toLowerCase().includes(normalizedQuery)
    );
  }, [customDoodles, normalizedQuery]);

  const filteredBuiltinDoodles = useMemo(() => {
    return BUILTIN_DOODLES.filter((d) => {
      if (tab === 'doodles' && doodleCategory !== 'all' && d.category !== doodleCategory) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        d.name.toLowerCase().includes(normalizedQuery) ||
        d.keywords.some((k) => k.includes(normalizedQuery))
      );
    });
  }, [doodleCategory, normalizedQuery, tab]);

  const filteredBuiltinGifs = useMemo(() => {
    if (!normalizedQuery) return BUILTIN_ANIMATED_GIFS;
    return BUILTIN_ANIMATED_GIFS.filter(
      (g) =>
        g.name.toLowerCase().includes(normalizedQuery) ||
        g.keywords.some((k) => k.includes(normalizedQuery))
    );
  }, [normalizedQuery]);

  const stampOnCanvas = async (options: {
    src: string;
    alt: string;
    width: number;
    height: number;
    stickerKind: NonNullable<ImageObject['stickerKind']>;
    isAnimated?: boolean;
    uploadIfDataUrl?: boolean;
  }) => {
    if (!canEdit) return;

    const leftInset = 76;
    const rightInset = settings.showPropertiesPanel ? 304 : 24;
    const bottomInset = settings.showMinimap ? 152 : 76;
    const usableCenterX =
      leftInset + Math.max(160, stageSize.width - leftInset - rightInset) / 2;
    const usableCenterY =
      20 + Math.max(140, stageSize.height - 20 - bottomInset) / 2;

    const center = screenToWorld(
      { x: usableCenterX, y: usableCenterY },
      viewport
    );
    const offset = (stickerStagger++ % 6) * 26 - 30;
    const cx = Math.round(center.x + offset);
    const cy = Math.round(center.y + offset);

    let finalSrc = options.src;
    let assetId = createObjectId('stk');

    // Persist uploaded custom PNG/GIF stickers to board assets when backend is live
    if (
      options.uploadIfDataUrl &&
      boardId &&
      backendStatus === 'connected' &&
      options.src.startsWith('data:image/')
    ) {
      try {
        const ext = options.src.startsWith('data:image/gif') ? 'gif' : 'png';
        const file = dataUrlToFile(
          options.src,
          `${options.alt.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'sticker'}.${ext}`
        );
        const uploaded = await apiClient.uploadBoardAsset(
          boardId,
          file,
          shareToken
        );
        finalSrc = uploaded.asset.url;
        assetId = uploaded.asset.id;
      } catch {
        // Keep dataUrl fallback if upload fails
      }
    }

    const now = new Date().toISOString();
    const imgObj: ImageObject = {
      id: createObjectId('img'),
      type: 'image',
      assetId,
      src: finalSrc,
      alt: options.alt,
      naturalWidth: options.width,
      naturalHeight: options.height,
      x: Math.round(cx - options.width / 2),
      y: Math.round(cy - options.height / 2),
      width: options.width,
      height: options.height,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      locked: false,
      lockAspectRatio: true,
      groupId: null,
      frameId: null,
      isAnimated: options.isAnimated ?? isAnimatedImageUrl(finalSrc),
      stickerKind: options.stickerKind,
      createdAt: now,
      updatedAt: now,
    };

    addObject(imgObj);
    setActiveTool('select');
    pushToast({
      title: `Menempelkan "${options.alt}" ke kanvas`,
      variant: 'success',
    });
  };

  const handleUploadLocalGif = async (file: File) => {
    if (!canEdit) return;
    if (!file.type.startsWith('image/')) {
      pushToast({ title: 'Pilih file GIF atau gambar', variant: 'error' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      if (!dataUrl) return;
      void stampOnCanvas({
        src: dataUrl,
        alt: file.name.replace(/\.[^.]+$/, '') || 'Uploaded GIF',
        width: 220,
        height: 180,
        stickerKind: 'gif',
        isAnimated: true,
        uploadIfDataUrl: true,
      });
      onClose();
    };
    reader.readAsDataURL(file);
  };

  const handleAddGifUrl = () => {
    const cleaned = gifUrlInput.trim();
    if (!cleaned) return;
    try {
      const u = new URL(cleaned);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
      void stampOnCanvas({
        src: cleaned,
        alt: 'Web GIF',
        width: 220,
        height: 180,
        stickerKind: 'gif',
        isAnimated: true,
      });
      setGifUrlInput('');
      onClose();
    } catch {
      pushToast({
        title: 'Masukkan URL GIF http:// atau https:// yang valid',
        variant: 'error',
      });
    }
  };

  const handleCustomCreatedAndStamp = (sticker: CustomStickerRecord) => {
    void stampOnCanvas({
      src: sticker.dataUrl,
      alt: sticker.name,
      width: sticker.width,
      height: sticker.height,
      stickerKind: 'custom-sticker',
      isAnimated: sticker.isAnimated,
      uploadIfDataUrl: true,
    });
  };

  const handleCustomDoodleCreatedAndStamp = (doodle: CustomDoodleRecord) => {
    void stampOnCanvas({
      src: doodle.svgDataUrl,
      alt: doodle.name,
      width: doodle.width,
      height: doodle.height,
      stickerKind: 'custom-sticker',
      isAnimated: false,
    });
  };

  if (!isOpen && !makerOpen && !doodleMakerOpen) return null;

  return (
    <>
      {isOpen && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Stickers, Emojis and GIFs"
          data-testid="stickers-popover"
          className="pointer-events-auto absolute top-1/2 left-[60px] z-30 flex h-[540px] max-h-[82vh] w-[320px] -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/98 shadow-2xl shadow-slate-900/15 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/98 dark:shadow-black/50"
        >
          {/* Top Search & Create Sticker Button */}
          <div className="shrink-0 space-y-2 border-b border-slate-100 p-3 pb-2.5 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  aria-label="Search stickers, emojis, and GIFs"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim()) {
                      setGiphyCategory('trending');
                    }
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Cari sticker, doodle, emoji, GIF..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                data-testid="open-custom-sticker-maker-btn"
                disabled={!canEdit}
                onClick={() =>
                  tab === 'doodles' ? setDoodleMakerOpen(true) : setMakerOpen(true)
                }
                title={
                  tab === 'doodles'
                    ? 'Buat hand-drawn vector doodle sendiri'
                    : 'Buat sticker sendiri dari gambar'
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat
              </button>
            </div>

            {/* Category Tabs (All | Stickers | Doodles | Emojis | GIFs) */}
            <div
              role="tablist"
              aria-label="Media category"
              className="flex items-center gap-0.5 overflow-x-auto"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'stickers', label: 'Stickers' },
                  { id: 'doodles', label: 'Doodles' },
                  { id: 'emojis', label: 'Emojis' },
                  { id: 'gifs', label: 'GIFs' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  data-testid={`stickers-tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                    tab === t.id
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
            {/* MY CUSTOM STICKERS */}
            {(tab === 'all' || tab === 'stickers') && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    My Stickers ({filteredCustomStickers.length})
                  </h3>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setMakerOpen(true)}
                    className="text-[10px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    + Buat Sticker Baru
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setMakerOpen(true)}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-2 text-center text-indigo-600 transition-colors hover:border-indigo-400 hover:bg-indigo-50 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300"
                  >
                    <Plus className="h-5 w-5" />
                    <span className="text-[10px] leading-tight font-bold">
                      Tambah Sticker
                    </span>
                  </button>

                  {filteredCustomStickers.map((stk) => (
                    <div
                      key={stk.id}
                      data-testid={`my-sticker-card-${stk.id}`}
                      className="group relative flex aspect-square items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50/70 p-1.5 transition-all hover:border-indigo-400 hover:bg-white dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          void stampOnCanvas({
                            src: stk.dataUrl,
                            alt: stk.name,
                            width: stk.width,
                            height: stk.height,
                            stickerKind: 'custom-sticker',
                            isAnimated: stk.isAnimated,
                            uploadIfDataUrl: true,
                          });
                        }}
                        title={`Tempel "${stk.name}"`}
                        className="flex h-full w-full items-center justify-center"
                      >
                        <img
                          src={stk.dataUrl}
                          alt={stk.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete custom sticker ${stk.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCustomSticker(stk.id);
                        }}
                        className="absolute top-1 right-1 rounded-md bg-white/90 p-0.5 text-slate-400 opacity-0 shadow-xs transition-opacity group-hover:opacity-100 hover:text-rose-600 dark:bg-slate-900/90"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* BUILT-IN DIE-CUT STICKERS */}
            {(tab === 'all' || tab === 'stickers') &&
              filteredBuiltinStickers.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Die-Cut Stickers
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(tab === 'all'
                      ? filteredBuiltinStickers.slice(0, 6)
                      : filteredBuiltinStickers
                    ).map((stk) => (
                      <button
                        key={stk.id}
                        type="button"
                        data-testid={`builtin-sticker-${stk.id}`}
                        disabled={!canEdit}
                        onClick={() => {
                          void stampOnCanvas({
                            src: stk.dataUrl,
                            alt: stk.name,
                            width: stk.width,
                            height: stk.height,
                            stickerKind: 'sticker',
                            isAnimated: false,
                          });
                        }}
                        title={stk.name}
                        className="flex aspect-square items-center justify-center rounded-xl border border-transparent bg-slate-50/80 p-1.5 transition-all hover:scale-105 hover:border-indigo-300 hover:bg-white hover:shadow-sm dark:bg-slate-800/60 dark:hover:bg-slate-800"
                      >
                        <img
                          src={stk.dataUrl}
                          alt={stk.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}

            {/* HAND-DRAWN VECTOR DOODLES */}
            {(tab === 'all' || tab === 'doodles') && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <PenTool className="h-3.5 w-3.5 text-amber-500" />
                    Hand-Drawn Vectors
                  </h3>
                  {tab === 'doodles' ? (
                    <button
                      type="button"
                      data-testid="open-custom-doodle-maker-btn"
                      disabled={!canEdit}
                      onClick={() => setDoodleMakerOpen(true)}
                      className="text-[10px] font-bold text-amber-600 hover:underline dark:text-amber-400"
                    >
                      + Buat Doodle
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setTab('doodles')}
                      className="text-[10px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Semua ({BUILTIN_DOODLES.length}) →
                    </button>
                  )}
                </div>

                {/* Ink Color Picker & Categories inside dedicated Doodles tab */}
                {tab === 'doodles' && (
                  <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold text-slate-500">
                        Warna Tinta
                      </span>
                      <div className="flex items-center gap-1">
                        {DOODLE_INK_PALETTE.map((ink) => (
                          <button
                            key={ink.value}
                            type="button"
                            title={ink.label}
                            aria-label={`Doodle ink ${ink.label}`}
                            data-testid={`doodle-ink-${ink.label.toLowerCase().replace(/\s+/g, '-')}`}
                            onClick={() => setDoodleInkColor(ink.value)}
                            className={`h-4 w-4 rounded-full border transition-transform ${
                              doodleInkColor.toLowerCase() === ink.value.toLowerCase()
                                ? 'scale-110 ring-2 ring-indigo-500'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            style={{ backgroundColor: ink.value }}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom doodle ink color"
                          value={doodleInkColor}
                          onChange={(e) => setDoodleInkColor(e.target.value)}
                          className="h-4 w-5 cursor-pointer rounded border border-slate-300 bg-transparent"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'accents', label: '✨ Accents' },
                          { id: 'arrows', label: '↪ Arrows' },
                          { id: 'callouts', label: '💬 Callouts' },
                          { id: 'icons', label: '💡 Icons' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          data-testid={`doodle-cat-${cat.id}`}
                          onClick={() => setDoodleCategory(cat.id)}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            doodleCategory === cat.id
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'bg-white text-slate-600 hover:bg-slate-200/70 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* My Custom Hand-Drawn Doodles */}
                {tab === 'doodles' && (
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-bold text-slate-400">
                      My Doodles ({filteredCustomDoodles.length})
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setDoodleMakerOpen(true)}
                        className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/40 p-2 text-center text-amber-700 transition-colors hover:border-amber-500 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                      >
                        <PenTool className="h-4 w-4" />
                        <span className="text-[10px] leading-tight font-bold">
                          Gambar / Buat
                        </span>
                      </button>

                      {filteredCustomDoodles.map((ddl) => (
                        <div
                          key={ddl.id}
                          data-testid={`my-doodle-card-${ddl.id}`}
                          className="group relative flex aspect-square items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50/70 p-1.5 transition-all hover:border-amber-400 hover:bg-white dark:border-slate-700 dark:bg-slate-800/60"
                        >
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              void stampOnCanvas({
                                src: ddl.svgDataUrl,
                                alt: ddl.name,
                                width: ddl.width,
                                height: ddl.height,
                                stickerKind: 'custom-sticker',
                                isAnimated: false,
                              });
                            }}
                            title={`Tempel "${ddl.name}"`}
                            className="flex h-full w-full items-center justify-center"
                          >
                            <img
                              src={ddl.svgDataUrl}
                              alt={ddl.name}
                              className="max-h-full max-w-full object-contain"
                            />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete custom doodle ${ddl.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeCustomDoodle(ddl.id);
                            }}
                            className="absolute top-1 right-1 rounded-md bg-white/90 p-0.5 text-slate-400 opacity-0 shadow-xs transition-opacity group-hover:opacity-100 hover:text-rose-600 dark:bg-slate-900/90"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Built-in 32 Hand-Drawn Vector Doodles Grid */}
                {filteredBuiltinDoodles.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {(tab === 'all'
                      ? filteredBuiltinDoodles.slice(0, 6)
                      : filteredBuiltinDoodles
                    ).map((doodle) => {
                      const svgUrl = doodleToSvgDataUrl(doodle, doodleInkColor);
                      const isWhiteInk =
                        doodleInkColor.toLowerCase() === '#ffffff' ||
                        doodleInkColor.toLowerCase() === '#fff';
                      return (
                        <button
                          key={doodle.id}
                          type="button"
                          data-testid={`builtin-doodle-${doodle.id}`}
                          disabled={!canEdit}
                          onClick={() => {
                            void stampOnCanvas({
                              src: svgUrl,
                              alt: doodle.name,
                              width: doodle.width,
                              height: doodle.height,
                              stickerKind: 'sticker',
                              isAnimated: false,
                            });
                          }}
                          title={doodle.name}
                          className={`flex aspect-square items-center justify-center rounded-xl border border-transparent p-2 transition-all hover:scale-105 hover:border-amber-400 hover:shadow-sm ${
                            isWhiteInk
                              ? 'bg-slate-900 hover:bg-slate-800'
                              : 'bg-slate-50/90 hover:bg-white dark:bg-slate-800/70 dark:hover:bg-slate-800'
                          }`}
                        >
                          <img
                            src={svgUrl}
                            alt={doodle.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* EMOJIS */}
            {(tab === 'all' || tab === 'emojis') && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    Emojis
                  </h3>
                  {tab === 'emojis' && (
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'reactions', label: '😊' },
                          { id: 'work', label: '💡' },
                          { id: 'celebration', label: '🎉' },
                          { id: 'fun', label: '🐱' },
                          { id: 'symbols', label: '✅' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setEmojiCategory(cat.id)}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            emojiCategory === cat.id
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {(tab === 'all'
                    ? filteredEmojis.slice(0, 18)
                    : filteredEmojis
                  ).map((item) => (
                    <button
                      key={`${item.category}-${item.name}`}
                      type="button"
                      data-testid={`emoji-item-${item.name.toLowerCase().replace(/\s+/g, '-')}`}
                      disabled={!canEdit}
                      onClick={() => {
                        void stampOnCanvas({
                          src: emojiToSvgDataUrl(item.emoji),
                          alt: `Emoji ${item.name}`,
                          width: 96,
                          height: 96,
                          stickerKind: 'emoji',
                          isAnimated: false,
                        });
                      }}
                      title={item.name}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-2xl transition-transform hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ANIMATED GIFS */}
            {(tab === 'all' || tab === 'gifs') && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <Film className="h-3.5 w-3.5 text-fuchsia-500" />
                    {giphyApiKey.trim() && giphyMediaType === 'stickers'
                      ? 'GIPHY Stickers'
                      : 'Animated GIFs'}
                  </h3>
                  {tab === 'gifs' ? (
                    <button
                      type="button"
                      data-testid="giphy-settings-btn"
                      onClick={() => setGiphySettingsOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {giphyApiKey.trim() ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      ) : (
                        <Settings2 className="h-2.5 w-2.5" />
                      )}
                      {giphyApiKey.trim()
                        ? `GIPHY · ${giphyRating.toUpperCase()}`
                        : 'GIPHY API'}
                    </button>
                  ) : (
                    giphyResults.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTab('gifs')}
                        className="text-[10px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Lihat semua →
                      </button>
                    )
                  )}
                </div>

                {/* Upload Local .GIF or Paste Web GIF URL */}
                {tab === 'gifs' && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-800/50">
                    <input
                      ref={gifFileInputRef}
                      type="file"
                      accept="image/gif,image/webp,image/png"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUploadLocalGif(f);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => gifFileInputRef.current?.click()}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/30 dark:bg-slate-900 dark:text-indigo-300"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload File .GIF dari Komputer
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddGifUrl();
                      }}
                      className="flex items-center gap-1"
                    >
                      <div className="relative flex-1">
                        <Link2 className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                        <input
                          type="url"
                          aria-label="Paste animated GIF URL"
                          value={gifUrlInput}
                          onChange={(e) => setGifUrlInput(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          placeholder="Atau paste URL .gif..."
                          className="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2 pl-6 text-[11px] outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!canEdit || !gifUrlInput.trim()}
                        className="rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-40 dark:bg-indigo-600"
                      >
                        Add
                      </button>
                    </form>

                    {giphySettingsOpen && (
                      <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Masukkan API key gratis dari{' '}
                          <a
                            href="https://developers.giphy.com/"
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-indigo-600 hover:underline"
                          >
                            GIPHY Developers
                          </a>{' '}
                          (tersimpan otomatis &amp; hasil di-cache agar hemat kuota).
                        </p>
                        <input
                          type="password"
                          aria-label="Optional GIPHY API key"
                          data-testid="giphy-api-key-input"
                          value={giphyApiKey}
                          onChange={(e) => setGiphyApiKey(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          placeholder="Paste GIPHY API key (opsional)..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <div className="space-y-1">
                          <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Filter Rating Konten
                          </span>
                          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-900">
                            {(
                              [
                                { id: 'g', label: 'G (Ketat)' },
                                { id: 'pg', label: 'PG' },
                                { id: 'pg-13', label: 'PG-13' },
                              ] as { id: GiphyRating; label: string }[]
                            ).map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                data-testid={`giphy-rating-${r.id}`}
                                onClick={() => setGiphyRating(r.id)}
                                className={`rounded-md py-1 text-[10px] font-semibold transition-colors ${
                                  giphyRating === r.id
                                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* GIPHY Pro Controls: GIFs vs Transparent GIPHY Stickers + Quick Categories */}
                {tab === 'gifs' && giphyApiKey.trim().length > 0 && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                      <button
                        type="button"
                        data-testid="giphy-mode-gifs"
                        onClick={() => setGiphyMediaType('gifs')}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                          giphyMediaType === 'gifs'
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        GIFs
                      </button>
                      <button
                        type="button"
                        data-testid="giphy-mode-stickers"
                        onClick={() => setGiphyMediaType('stickers')}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                          giphyMediaType === 'stickers'
                            ? 'bg-white text-fuchsia-600 shadow-xs dark:bg-slate-700 dark:text-fuchsia-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        GIPHY Stickers ✨
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {GIPHY_CATEGORIES.map((cat) => {
                        const active = !query.trim() && giphyCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            data-testid={`giphy-cat-${cat.id}`}
                            onClick={() => {
                              setQuery('');
                              setGiphyCategory(cat.id);
                            }}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                              active
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* GIPHY Error Alert */}
                {giphyError && (
                  <div
                    role="alert"
                    data-testid="giphy-error-alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[10px] font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    {giphyError}
                  </div>
                )}

                {/* Live GIPHY Results (when API key configured) */}
                {isLoadingGiphy && (
                  <div className="flex items-center justify-center gap-1.5 py-3 text-[11px] text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Memuat {giphyMediaType === 'stickers' ? 'GIPHY Stickers' : 'GIF'}...
                  </div>
                )}

                {!isLoadingGiphy && giphyResults.length > 0 && (
                  <div className="space-y-2">
                    {tab === 'gifs' && (
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span data-testid="giphy-count-label">
                          Menampilkan {giphyResults.length}
                          {giphyTotalCount > giphyResults.length
                            ? ` dari ${giphyTotalCount.toLocaleString('id-ID')}`
                            : ''}{' '}
                          {giphyMediaType === 'stickers' ? 'stickers' : 'GIFs'}
                        </span>
                        <span className="uppercase">{giphyRating}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5">
                      {(tab === 'all' ? giphyResults.slice(0, 9) : giphyResults).map(
                        (g) => (
                          <button
                            key={g.id}
                            type="button"
                            data-testid={`giphy-result-${g.id}`}
                            disabled={!canEdit}
                            onClick={() => {
                              void stampOnCanvas({
                                src: g.fullUrl,
                                alt: g.title,
                                width: g.width,
                                height: g.height,
                                stickerKind: 'gif',
                                isAnimated: true,
                              });
                            }}
                            title={g.title}
                            className={`aspect-square overflow-hidden rounded-xl border border-slate-200 transition-transform hover:scale-105 dark:border-slate-700 ${
                              giphyMediaType === 'stickers'
                                ? 'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:8px_8px] bg-slate-50 p-1 dark:bg-slate-800/80'
                                : 'bg-slate-100 dark:bg-slate-800'
                            }`}
                          >
                            <img
                              src={g.previewUrl}
                              alt={g.title}
                              loading="lazy"
                              className={`h-full w-full ${
                                giphyMediaType === 'stickers'
                                  ? 'object-contain'
                                  : 'object-cover'
                              }`}
                            />
                          </button>
                        )
                      )}
                    </div>

                    {tab === 'gifs' && giphyHasMore && (
                      <button
                        type="button"
                        data-testid="giphy-load-more-btn"
                        disabled={isLoadingMoreGiphy}
                        onClick={() => void handleLoadMoreGiphy()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 py-1.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                      >
                        {isLoadingMoreGiphy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Memuat...
                          </>
                        ) : (
                          <>
                            Muat Lebih Banyak (+{GIPHY_PAGE_SIZE})
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}

                {/* Built-in Offline Animated Reaction Graphics */}
                {filteredBuiltinGifs.length > 0 && (
                  <div className="space-y-1.5">
                    {giphyApiKey.trim().length > 0 && tab === 'gifs' && (
                      <span className="block text-[10px] font-semibold text-slate-400">
                        Animasi Bawaan (Offline)
                      </span>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      {(tab === 'all'
                        ? filteredBuiltinGifs.slice(0, 6)
                        : filteredBuiltinGifs
                      ).map((gif) => (
                        <button
                          key={gif.id}
                          type="button"
                          data-testid={`builtin-gif-${gif.id}`}
                          disabled={!canEdit}
                          onClick={() => {
                            void stampOnCanvas({
                              src: gif.dataUrl,
                              alt: gif.name,
                              width: gif.width,
                              height: gif.height,
                              stickerKind: 'gif',
                              isAnimated: true,
                            });
                          }}
                          title={gif.name}
                          className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50 transition-transform hover:scale-105 hover:border-fuchsia-400 hover:shadow-sm dark:border-slate-700 dark:bg-slate-800"
                        >
                          <img
                            src={gif.dataUrl}
                            alt={gif.name}
                            className="aspect-square w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      <CustomStickerModal
        isOpen={makerOpen}
        onClose={() => setMakerOpen(false)}
        onCreatedAndStamp={handleCustomCreatedAndStamp}
      />

      <CustomDoodleModal
        isOpen={doodleMakerOpen}
        onClose={() => setDoodleMakerOpen(false)}
        onCreatedAndStamp={handleCustomDoodleCreatedAndStamp}
      />
    </>
  );
};
