import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BROWSER_WALLPAPER_PRESETS,
  buildSearchEngineUrl,
  getFaviconUrl,
  useBrowserPreferencesStore,
} from '../../../store/browserPreferencesStore';
import { useToastStore } from '../../../store/toastStore';
import { looksLikeBrowserUrl, normalizeBrowserUrl } from '../../../utils/browserTabs';

interface BrowserNewTabPageProps {
  onNavigate: (url: string) => void;
  compact?: boolean;
}

const QUICK_CUSTOM_ENGINE_PRESETS = [
  {
    name: 'TikTok',
    urlTemplate: 'https://www.tiktok.com/search?q={q}',
    icon: '♪',
  },
  {
    name: 'ArtStation',
    urlTemplate: 'https://www.artstation.com/search?sort_by=relevance&query={q}',
    icon: '🎨',
  },
  {
    name: 'Behance',
    urlTemplate: 'https://www.behance.net/search/projects/{q}',
    icon: 'Bē',
  },
  {
    name: 'GitHub',
    urlTemplate: 'https://github.com/search?q={q}',
    icon: '🐙',
  },
  {
    name: 'Reddit',
    urlTemplate: 'https://www.reddit.com/search/?q={q}',
    icon: '👽',
  },
  {
    name: 'Pixiv',
    urlTemplate: 'https://www.pixiv.net/en/tags/{q}/artworks',
    icon: 'P',
  },
];

async function compressWallpaperFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      const img = new window.Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid'));
      img.onload = () => {
        const maxDim = 1600;
        let width = img.naturalWidth || 1280;
        let height = img.naturalHeight || 720;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          const webp = canvas.toDataURL('image/webp', 0.86);
          if (webp.startsWith('data:image/webp')) {
            resolve(webp);
            return;
          }
        } catch {
          // fallback to jpeg
        }
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function getGreetingAndClock(): { clock: string; greeting: string } {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const hour = now.getHours();
  const greeting =
    hour < 11
      ? 'Selamat pagi'
      : hour < 15
        ? 'Selamat siang'
        : hour < 19
          ? 'Selamat sore'
          : 'Selamat malam';
  return { clock: `${hh}:${mm}`, greeting };
}

export const BrowserNewTabPage: React.FC<BrowserNewTabPageProps> = ({
  onNavigate,
  compact = false,
}) => {
  const searchEngines = useBrowserPreferencesStore((s) => s.searchEngines);
  const defaultSearchEngineId = useBrowserPreferencesStore(
    (s) => s.defaultSearchEngineId
  );
  const setDefaultSearchEngine = useBrowserPreferencesStore(
    (s) => s.setDefaultSearchEngine
  );
  const addSearchEngine = useBrowserPreferencesStore((s) => s.addSearchEngine);
  const removeSearchEngine = useBrowserPreferencesStore(
    (s) => s.removeSearchEngine
  );

  const wallpaperMode = useBrowserPreferencesStore((s) => s.wallpaperMode);
  const wallpaperPresetId = useBrowserPreferencesStore((s) => s.wallpaperPresetId);
  const customWallpaperSrc = useBrowserPreferencesStore(
    (s) => s.customWallpaperSrc
  );
  const wallpaperBlur = useBrowserPreferencesStore((s) => s.wallpaperBlur);
  const wallpaperDim = useBrowserPreferencesStore((s) => s.wallpaperDim);
  const setWallpaperPreset = useBrowserPreferencesStore(
    (s) => s.setWallpaperPreset
  );
  const setCustomWallpaper = useBrowserPreferencesStore(
    (s) => s.setCustomWallpaper
  );
  const clearCustomWallpaper = useBrowserPreferencesStore(
    (s) => s.clearCustomWallpaper
  );
  const updateWallpaperTuning = useBrowserPreferencesStore(
    (s) => s.updateWallpaperTuning
  );

  const bookmarks = useBrowserPreferencesStore((s) => s.bookmarks);
  const addBookmark = useBrowserPreferencesStore((s) => s.addBookmark);
  const removeBookmark = useBrowserPreferencesStore((s) => s.removeBookmark);

  const pushToast = useToastStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [selectedEngineId, setSelectedEngineId] = useState(defaultSearchEngineId);
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [showAddEngineForm, setShowAddEngineForm] = useState(false);
  const [newEngineName, setNewEngineName] = useState('');
  const [newEngineTemplate, setNewEngineTemplate] = useState('');
  const [newEngineIcon, setNewEngineIcon] = useState('');
  const [newEngineMakeDefault, setNewEngineMakeDefault] = useState(true);

  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [isUploadingWallpaper, setIsUploadingWallpaper] = useState(false);

  const [addShortcutOpen, setAddShortcutOpen] = useState(false);
  const [shortcutTitle, setShortcutTitle] = useState('');
  const [shortcutUrl, setShortcutUrl] = useState('');

  const [timeInfo, setTimeInfo] = useState(getGreetingAndClock);
  const [brokenFavicons, setBrokenFavicons] = useState<Record<string, boolean>>({});

  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedEngineId(defaultSearchEngineId);
  }, [defaultSearchEngineId]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeInfo(getGreetingAndClock());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeEngine = useMemo(
    () =>
      searchEngines.find((e) => e.id === selectedEngineId) ??
      searchEngines.find((e) => e.id === defaultSearchEngineId) ??
      searchEngines[0]!,
    [searchEngines, selectedEngineId, defaultSearchEngineId]
  );

  const activePreset = useMemo(
    () =>
      BROWSER_WALLPAPER_PRESETS.find((p) => p.id === wallpaperPresetId) ??
      BROWSER_WALLPAPER_PRESETS[0]!,
    [wallpaperPresetId]
  );

  const speedDialItems = useMemo(() => {
    const barItems = bookmarks.filter((b) => b.folderId === 'bar');
    const source = barItems.length > 0 ? barItems : bookmarks;
    return source.slice(0, 10);
  }, [bookmarks]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (looksLikeBrowserUrl(trimmed)) {
      onNavigate(normalizeBrowserUrl(trimmed));
      return;
    }
    const targetUrl = buildSearchEngineUrl(activeEngine, trimmed);
    onNavigate(targetUrl);
  };

  const handleCreateCustomEngine = (e: React.FormEvent) => {
    e.preventDefault();
    const created = addSearchEngine({
      name: newEngineName,
      urlTemplate: newEngineTemplate,
      icon: newEngineIcon || undefined,
      makeDefault: newEngineMakeDefault,
    });
    if (!created) {
      pushToast({
        title: 'Template search engine tidak valid',
        description: 'Contoh: https://www.tiktok.com/search?q={q}',
        variant: 'error',
      });
      return;
    }
    setSelectedEngineId(created.id);
    setNewEngineName('');
    setNewEngineTemplate('');
    setNewEngineIcon('');
    setShowAddEngineForm(false);
    setEngineMenuOpen(false);
    pushToast({
      title: `Search engine "${created.name}" ditambahkan`,
      description: newEngineMakeDefault
        ? 'Dipakai sebagai mesin pencari default di New Tab & Omnibox.'
        : 'Tersedia di daftar mesin pencari.',
      variant: 'success',
    });
  };

  const handleWallpaperFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: 'Pilih file gambar (.jpg, .png, .webp)',
        variant: 'error',
      });
      return;
    }
    setIsUploadingWallpaper(true);
    try {
      const dataUrl = await compressWallpaperFileToDataUrl(file);
      const persisted = setCustomWallpaper(dataUrl);
      pushToast({
        title: 'Wallpaper browser diperbarui',
        description: persisted
          ? 'Tersimpan otomatis di semua jendela Native Browser.'
          : 'Aktif di sesi ini (ukuran file cukup besar untuk penyimpanan lokal).',
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal memuat gambar wallpaper',
        variant: 'error',
      });
    } finally {
      setIsUploadingWallpaper(false);
    }
  };

  const handleCreateShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    const added = addBookmark({
      title: shortcutTitle,
      url: shortcutUrl,
      folderId: 'bar',
    });
    if (!added) {
      pushToast({
        title: 'URL pintasan tidak valid',
        description: 'Masukkan alamat web seperti pinterest.com atau https://...',
        variant: 'error',
      });
      return;
    }
    setShortcutTitle('');
    setShortcutUrl('');
    setAddShortcutOpen(false);
    pushToast({
      title: `Pintasan "${added.title}" ditambahkan`,
      variant: 'success',
    });
  };

  return (
    <div
      data-testid="browser-new-tab-page"
      data-wallpaper-mode={wallpaperMode}
      data-wallpaper-preset={wallpaperPresetId}
      className="relative flex h-full w-full flex-col overflow-hidden bg-slate-950 text-white select-none"
      onClick={() => {
        if (engineMenuOpen) setEngineMenuOpen(false);
        if (wallpaperOpen) setWallpaperOpen(false);
      }}
    >
      {/* Background Wallpaper Layer */}
      {wallpaperMode === 'custom' && customWallpaperSrc ? (
        <img
          src={customWallpaperSrc}
          alt="Browser wallpaper"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-all duration-300"
          style={{
            filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined,
            transform: wallpaperBlur > 0 ? 'scale(1.06)' : undefined,
          }}
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0 transition-all duration-500"
          style={{
            background: activePreset.backgroundCss,
            filter: wallpaperBlur > 0 ? `blur(${Math.min(8, wallpaperBlur)}px)` : undefined,
            transform: wallpaperBlur > 0 ? 'scale(1.03)' : undefined,
          }}
        />
      )}

      {/* Subtle Dim + Vignette Overlay for Contrast */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          background: `radial-gradient(ellipse at 50% 35%, rgba(6, 10, 22, ${Math.max(
            0.08,
            wallpaperDim * 0.72
          ).toFixed(2)}) 0%, rgba(4, 7, 16, ${Math.min(
            0.88,
            wallpaperDim + 0.22
          ).toFixed(2)}) 100%)`,
        }}
      />

      {/* Top Action Bar */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-3">
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1 backdrop-blur-md">
          <Sparkles className="h-3 w-3 text-sky-300" />
          <span className="text-[10.5px] font-semibold text-white/90">
            {timeInfo.greeting}
          </span>
          <span className="text-[10px] font-mono text-white/60">
            {timeInfo.clock}
          </span>
        </div>

        <div
          className="relative"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            data-testid="browser-wallpaper-btn"
            onClick={() => {
              setWallpaperOpen((v) => !v);
              setEngineMenuOpen(false);
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-[11px] font-semibold text-white/90 backdrop-blur-md transition hover:border-white/30 hover:bg-black/55"
            title="Ganti wallpaper tampilan awal browser"
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-300" />
            <span>Wallpaper</span>
          </button>

          {wallpaperOpen && (
            <div
              data-testid="browser-wallpaper-popover"
              className="absolute right-0 mt-2 w-72 rounded-2xl border border-white/15 bg-slate-950/95 p-3.5 text-slate-100 shadow-2xl shadow-black/70 backdrop-blur-xl"
            >
              <div className="mb-2.5 flex items-center justify-between">
                <div>
                  <h4 className="text-[12px] font-bold text-white">
                    Wallpaper Tampilan Awal
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Berlaku global di semua tab baru browser
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWallpaperOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Tutup pengaturan wallpaper"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Preset Grid */}
              <div className="grid grid-cols-3 gap-1.5">
                {BROWSER_WALLPAPER_PRESETS.map((preset) => {
                  const isActive =
                    wallpaperMode === 'preset' && wallpaperPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`wallpaper-preset-${preset.id}`}
                      onClick={() => setWallpaperPreset(preset.id)}
                      className={`group relative h-14 overflow-hidden rounded-xl border text-left transition ${
                        isActive
                          ? 'border-sky-400 ring-2 ring-sky-400/50'
                          : 'border-white/15 hover:border-white/35'
                      }`}
                      style={{ background: preset.previewCss }}
                    >
                      <span className="absolute right-1.5 bottom-1 left-1.5 truncate text-[9px] font-semibold text-white drop-shadow">
                        {preset.name}
                      </span>
                      {isActive && (
                        <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Upload Own Photo */}
              <div className="mt-3 flex items-center gap-1.5">
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleWallpaperFileSelected}
                  className="hidden"
                  data-testid="wallpaper-upload-input"
                />
                <button
                  type="button"
                  data-testid="wallpaper-upload-btn"
                  disabled={isUploadingWallpaper}
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-sky-500 disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {isUploadingWallpaper
                      ? 'Memproses foto...'
                      : 'Upload Foto Sendiri'}
                  </span>
                </button>
                {wallpaperMode === 'custom' && customWallpaperSrc && (
                  <button
                    type="button"
                    onClick={() => clearCustomWallpaper()}
                    className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-2.5 py-2 text-[10.5px] font-semibold text-rose-200 hover:bg-rose-500/25"
                    title="Hapus foto kustom"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Blur & Dim Sliders */}
              <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5">
                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-slate-300">
                    <span>Blur Latar</span>
                    <span className="font-mono text-slate-400">
                      {wallpaperBlur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={wallpaperBlur}
                    onChange={(e) =>
                      updateWallpaperTuning({ blur: Number(e.target.value) })
                    }
                    className="h-1.5 w-full cursor-pointer accent-sky-400"
                  />
                </label>

                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-slate-300">
                    <span>Gelapkan (Kontras)</span>
                    <span className="font-mono text-slate-400">
                      {Math.round(wallpaperDim * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.75}
                    step={0.03}
                    value={wallpaperDim}
                    onChange={(e) =>
                      updateWallpaperTuning({ dim: Number(e.target.value) })
                    }
                    className="h-1.5 w-full cursor-pointer accent-sky-400"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center Content: Hero Clock + Search Bar + Speed Dial */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-6">
        <div className="w-full max-w-[580px]">
          {/* Hero Branding / Clock */}
          <div className={`text-center ${compact ? 'mb-3' : 'mb-5'}`}>
            <div
              className={`font-bold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.45)] ${
                compact ? 'text-2xl' : 'text-4xl'
              }`}
            >
              {timeInfo.clock}
            </div>
            <p className="mt-1 text-[11px] font-medium text-white/75">
              Cari dengan{' '}
              <span className="font-bold text-sky-300">{activeEngine.name}</span>{' '}
              atau ketik alamat website langsung
            </p>
          </div>

          {/* Glassmorphic Search Bar with Custom Search Engine Picker */}
          <form
            data-testid="newtab-search-form"
            onSubmit={handleSearchSubmit}
            className="relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-1.5 rounded-2xl border border-white/20 bg-slate-950/65 p-1.5 shadow-2xl shadow-black/45 backdrop-blur-xl focus-within:border-sky-400/80 focus-within:ring-2 focus-within:ring-sky-400/25">
              {/* Engine Selector Trigger */}
              <button
                type="button"
                data-testid="newtab-engine-picker"
                onClick={() => {
                  setEngineMenuOpen((v) => !v);
                  setWallpaperOpen(false);
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/10 px-2.5 py-2 text-[11.5px] font-bold text-white transition hover:bg-white/15"
                title="Pilih atau tambah Search Engine"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-sky-500/25 text-[11px]">
                  {activeEngine.icon}
                </span>
                <span className="max-w-[92px] truncate">{activeEngine.name}</span>
                <ChevronDown className="h-3.5 w-3.5 text-white/70" />
              </button>

              {/* Query Input */}
              <input
                ref={searchInputRef}
                type="text"
                data-testid="newtab-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Cari di ${activeEngine.name} atau ketik URL...`}
                className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[13px] text-white outline-none placeholder:text-white/50 select-text"
              />

              <button
                type="submit"
                data-testid="newtab-search-submit"
                className="flex shrink-0 items-center gap-1 rounded-xl bg-sky-500 px-3.5 py-2 text-[11.5px] font-bold text-white shadow-md shadow-sky-500/25 transition hover:bg-sky-400"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cari</span>
              </button>
            </div>

            {/* Search Engine Switcher & Custom Creator Dropdown */}
            {engineMenuOpen && (
              <div
                data-testid="newtab-engine-dropdown"
                className="absolute top-full left-0 z-30 mt-2 w-full max-w-[440px] rounded-2xl border border-white/15 bg-slate-950/96 p-3 text-slate-100 shadow-2xl shadow-black/75 backdrop-blur-xl"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold tracking-wide text-slate-300 uppercase">
                    Pilih Search Engine
                  </span>
                  <button
                    type="button"
                    data-testid="toggle-add-engine-btn"
                    onClick={() => setShowAddEngineForm((v) => !v)}
                    className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-2 py-1 text-[10.5px] font-semibold text-sky-300 transition hover:bg-sky-500/30"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{showAddEngineForm ? 'Tutup Form' : 'Tambah Custom'}</span>
                  </button>
                </div>

                {/* Engine List */}
                <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
                  {searchEngines.map((eng) => {
                    const isSelected = eng.id === activeEngine.id;
                    const isDefault = eng.id === defaultSearchEngineId;
                    return (
                      <div
                        key={eng.id}
                        data-testid={`engine-option-${eng.id}`}
                        className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 transition ${
                          isSelected
                            ? 'border-sky-400/70 bg-sky-500/20 text-white'
                            : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEngineId(eng.id);
                            setEngineMenuOpen(false);
                            searchInputRef.current?.focus();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/10 text-[10.5px]">
                            {eng.icon}
                          </span>
                          <span className="truncate text-[11px] font-semibold">
                            {eng.name}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setDefaultSearchEngine(eng.id);
                              setSelectedEngineId(eng.id);
                              pushToast({
                                title: `${eng.name} dijadikan Search Engine default`,
                                variant: 'success',
                              });
                            }}
                            title={
                              isDefault
                                ? 'Search Engine Default'
                                : 'Jadikan Default (New Tab & Omnibox)'
                            }
                            className={`rounded p-1 transition ${
                              isDefault
                                ? 'text-amber-400'
                                : 'text-slate-500 hover:bg-white/10 hover:text-amber-300'
                            }`}
                          >
                            <Star
                              className="h-3 w-3"
                              fill={isDefault ? 'currentColor' : 'none'}
                            />
                          </button>
                          {!eng.builtin && (
                            <button
                              type="button"
                              onClick={() => removeSearchEngine(eng.id)}
                              title={`Hapus ${eng.name}`}
                              className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add Custom Search Engine Form */}
                {showAddEngineForm && (
                  <div
                    data-testid="add-search-engine-form"
                    className="mt-2.5 rounded-xl border border-sky-500/30 bg-slate-900/90 p-2.5"
                  >
                    <div className="mb-1.5 text-[10px] font-semibold text-sky-300">
                      Tambah Search Engine Sendiri (gunakan {'{q}'} untuk kata kunci)
                    </div>

                    {/* 1-click quick templates */}
                    <div className="mb-2 flex flex-wrap gap-1">
                      {QUICK_CUSTOM_ENGINE_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => {
                            setNewEngineName(preset.name);
                            setNewEngineTemplate(preset.urlTemplate);
                            setNewEngineIcon(preset.icon);
                          }}
                          className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-300 hover:border-sky-400/50 hover:bg-sky-500/20 hover:text-white"
                        >
                          + {preset.name}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-[1fr_56px] gap-1.5">
                      <input
                        type="text"
                        data-testid="custom-engine-name-input"
                        value={newEngineName}
                        onChange={(e) => setNewEngineName(e.target.value)}
                        placeholder="Nama (mis. TikTok)"
                        className="rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400 select-text"
                      />
                      <input
                        type="text"
                        data-testid="custom-engine-icon-input"
                        value={newEngineIcon}
                        onChange={(e) => setNewEngineIcon(e.target.value)}
                        placeholder="Ikon"
                        maxLength={4}
                        className="rounded-lg border border-white/15 bg-slate-950 px-2 py-1.5 text-center text-[11px] text-white outline-none focus:border-sky-400 select-text"
                      />
                    </div>
                    <input
                      type="text"
                      data-testid="custom-engine-template-input"
                      value={newEngineTemplate}
                      onChange={(e) => setNewEngineTemplate(e.target.value)}
                      placeholder="https://www.tiktok.com/search?q={q}"
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400 select-text"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={newEngineMakeDefault}
                          onChange={(e) => setNewEngineMakeDefault(e.target.checked)}
                          className="accent-sky-500"
                        />
                        <span>Jadikan Default</span>
                      </label>
                      <button
                        type="button"
                        data-testid="custom-engine-save-btn"
                        onClick={handleCreateCustomEngine}
                        className="rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-500"
                      >
                        Simpan Engine
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Speed-Dial Shortcuts Grid (Synced with Global Bookmarks Bar) */}
          <div className={compact ? 'mt-4' : 'mt-6'}>
            <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5">
              {speedDialItems.map((bm) => {
                const fav = bm.faviconUrl ?? getFaviconUrl(bm.url);
                const showFav = Boolean(fav) && !brokenFavicons[bm.id];
                return (
                  <div
                    key={bm.id}
                    className="group relative flex flex-col items-center rounded-2xl border border-white/10 bg-black/25 px-2 py-2.5 backdrop-blur-md transition hover:-translate-y-0.5 hover:border-white/25 hover:bg-black/40"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate(bm.url)}
                      className="flex w-full flex-col items-center gap-1.5"
                      title={bm.url}
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 shadow-sm">
                        {showFav ? (
                          <img
                            src={fav!}
                            alt=""
                            className="h-5 w-5 rounded-sm object-contain"
                            onError={() =>
                              setBrokenFavicons((prev) => ({
                                ...prev,
                                [bm.id]: true,
                              }))
                            }
                          />
                        ) : (
                          <span className="text-xs font-bold text-sky-200">
                            {bm.title.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <span className="w-full truncate text-center text-[10.5px] font-medium text-white/90">
                        {bm.title}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeBookmark(bm.id);
                      }}
                      title={`Hapus pintasan ${bm.title}`}
                      className="absolute top-1 right-1 hidden h-4 w-4 items-center justify-center rounded-full bg-black/60 text-white/75 hover:bg-rose-600 hover:text-white group-hover:flex"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}

              {/* Add Shortcut Tile */}
              <button
                type="button"
                data-testid="newtab-add-shortcut-btn"
                onClick={() => setAddShortcutOpen((v) => !v)}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/20 bg-black/15 px-2 py-2.5 text-white/75 backdrop-blur-md transition hover:border-sky-400/70 hover:bg-sky-500/15 hover:text-white"
                title="Tambah pintasan baru ke Bookmarks Bar"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                  <Plus className="h-4 w-4" />
                </div>
                <span className="text-[10.5px] font-medium">Pintasan</span>
              </button>
            </div>

            {/* Inline Add Shortcut Form */}
            {addShortcutOpen && (
              <form
                onSubmit={handleCreateShortcut}
                className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/85 p-2 backdrop-blur-md"
              >
                <input
                  type="text"
                  value={shortcutTitle}
                  onChange={(e) => setShortcutTitle(e.target.value)}
                  placeholder="Nama (mis. Notion)"
                  className="min-w-[110px] flex-1 rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400 select-text"
                />
                <input
                  type="text"
                  value={shortcutUrl}
                  onChange={(e) => setShortcutUrl(e.target.value)}
                  placeholder="URL (mis. notion.so)"
                  className="min-w-[160px] flex-[1.5] rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400 select-text"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-sky-500"
                >
                  Tambah
                </button>
                <button
                  type="button"
                  onClick={() => setAddShortcutOpen(false)}
                  className="rounded-lg px-2 py-1.5 text-[11px] text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  Batal
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
