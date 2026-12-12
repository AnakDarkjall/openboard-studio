import {
  Bookmark,
  ChevronDown,
  Download,
  Folder,
  FolderPlus,
  Globe,
  HardDriveDownload,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  exportChromeBookmarksHtml,
  getBookmarkMatchKey,
  getFaviconUrl,
  parseChromeBookmarksHtml,
  useBrowserPreferencesStore,
} from '../../../store/browserPreferencesStore';
import { useToastStore } from '../../../store/toastStore';
import { isNewTabUrl } from '../../../utils/browserTabs';
import { getOpenBoardDesktopBridge } from '../../../utils/desktopBridge';

interface OmniboxBookmarkStarProps {
  url: string;
  title: string;
  disabled?: boolean;
}

export const OmniboxBookmarkStar: React.FC<OmniboxBookmarkStarProps> = ({
  url,
  title,
  disabled = false,
}) => {
  const bookmarks = useBrowserPreferencesStore((s) => s.bookmarks);
  const bookmarkFolders = useBrowserPreferencesStore((s) => s.bookmarkFolders);
  const addBookmark = useBrowserPreferencesStore((s) => s.addBookmark);
  const updateBookmark = useBrowserPreferencesStore((s) => s.updateBookmark);
  const removeBookmark = useBrowserPreferencesStore((s) => s.removeBookmark);
  const addFolder = useBrowserPreferencesStore((s) => s.addFolder);
  const pushToast = useToastStore((s) => s.pushToast);

  const [open, setOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftFolderId, setDraftFolderId] = useState('bar');
  const [newFolderName, setNewFolderName] = useState('');
  const [addingFolder, setAddingFolder] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const canBookmark = Boolean(url) && !isNewTabUrl(url) && /^https?:\/\//i.test(url);

  const existingBookmark = useMemo(() => {
    if (!canBookmark) return null;
    const key = getBookmarkMatchKey(url);
    return bookmarks.find((b) => getBookmarkMatchKey(b.url) === key) ?? null;
  }, [bookmarks, canBookmark, url]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  const handleToggleStar = () => {
    if (!canBookmark || disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    if (existingBookmark) {
      setDraftTitle(existingBookmark.title);
      setDraftFolderId(existingBookmark.folderId);
      setOpen(true);
    } else {
      const created = addBookmark({
        title: title || url,
        url,
        folderId: 'bar',
      });
      if (created) {
        setDraftTitle(created.title);
        setDraftFolderId(created.folderId);
        setOpen(true);
        pushToast({
          title: `Ditambahkan ke Bookmarks Global`,
          description: created.title,
          variant: 'success',
        });
      }
    }
  };

  const handleSave = (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    let targetFolder = draftFolderId;
    if (addingFolder && newFolderName.trim()) {
      const createdFolder = addFolder(newFolderName.trim());
      if (createdFolder) targetFolder = createdFolder.id;
    }
    if (existingBookmark) {
      updateBookmark(existingBookmark.id, {
        title: draftTitle,
        folderId: targetFolder,
      });
    } else if (canBookmark) {
      addBookmark({
        title: draftTitle || title || url,
        url,
        folderId: targetFolder,
      });
    }
    setAddingFolder(false);
    setNewFolderName('');
    setOpen(false);
  };

  const handleRemove = () => {
    if (existingBookmark) {
      removeBookmark(existingBookmark.id);
      pushToast({
        title: 'Bookmark dihapus',
        variant: 'info',
      });
    }
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center">
      <button
        type="button"
        data-testid="omnibox-bookmark-star"
        data-bookmarked={existingBookmark ? 'true' : 'false'}
        disabled={!canBookmark || disabled}
        onClick={handleToggleStar}
        title={
          !canBookmark
            ? 'Buka situs web untuk menyimpan bookmark'
            : existingBookmark
              ? 'Edit atau hapus bookmark ini'
              : 'Simpan ke Bookmarks Global (★)'
        }
        className={`flex h-6 w-6 items-center justify-center rounded-md transition disabled:opacity-30 ${
          existingBookmark
            ? 'text-amber-400 hover:bg-amber-500/15'
            : 'text-slate-400 hover:bg-slate-200/70 hover:text-amber-500 dark:hover:bg-slate-700/70 dark:hover:text-amber-300'
        }`}
      >
        <Star
          className="h-3.5 w-3.5"
          fill={existingBookmark ? 'currentColor' : 'none'}
        />
      </button>

      {open && (
        <div
          data-testid="bookmark-star-popover"
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              handleSave(e);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
          }}
          className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-slate-700/90 bg-slate-950/98 p-3 text-slate-100 shadow-2xl shadow-black/70 backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-amber-400" fill="currentColor" />
              <span className="text-[11.5px] font-bold">
                {existingBookmark ? 'Edit Bookmark' : 'Bookmark Ditambahkan'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            <label className="block">
              <span className="mb-0.5 block text-[10px] font-semibold text-slate-400">
                Nama
              </span>
              <input
                type="text"
                data-testid="bookmark-star-title-input"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white outline-none focus:border-sky-400 select-text"
              />
            </label>

            <label className="block">
              <div className="mb-0.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-400">
                  Folder
                </span>
                <button
                  type="button"
                  onClick={() => setAddingFolder((v) => !v)}
                  className="text-[10px] font-semibold text-sky-400 hover:text-sky-300"
                >
                  {addingFolder ? 'Batal' : '+ Folder Baru'}
                </button>
              </div>
              {addingFolder ? (
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Nama folder baru..."
                  className="w-full rounded-lg border border-sky-500/60 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white outline-none select-text"
                />
              ) : (
                <select
                  data-testid="bookmark-star-folder-select"
                  value={draftFolderId}
                  onChange={(e) => setDraftFolderId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-white outline-none focus:border-sky-400"
                >
                  {bookmarkFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="bookmark-star-remove-btn"
              onClick={handleRemove}
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[10.5px] font-semibold text-rose-300 hover:bg-rose-500/20"
            >
              Hapus
            </button>
            <button
              type="button"
              data-testid="bookmark-star-save-btn"
              onClick={handleSave}
              className="rounded-lg bg-sky-600 px-3 py-1 text-[10.5px] font-bold text-white hover:bg-sky-500"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface BrowserBookmarksBarProps {
  onNavigate: (url: string) => void;
  currentUrl?: string;
  currentTitle?: string;
}

export const BrowserBookmarksBar: React.FC<BrowserBookmarksBarProps> = ({
  onNavigate,
  currentUrl,
  currentTitle,
}) => {
  const bookmarks = useBrowserPreferencesStore((s) => s.bookmarks);
  const bookmarkFolders = useBrowserPreferencesStore((s) => s.bookmarkFolders);
  const addBookmark = useBrowserPreferencesStore((s) => s.addBookmark);
  const removeBookmark = useBrowserPreferencesStore((s) => s.removeBookmark);
  const addFolder = useBrowserPreferencesStore((s) => s.addFolder);
  const removeFolder = useBrowserPreferencesStore((s) => s.removeFolder);
  const importBookmarksBatch = useBrowserPreferencesStore(
    (s) => s.importBookmarksBatch
  );
  const pushToast = useToastStore((s) => s.pushToast);

  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [newFolderInput, setNewFolderInput] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [newBmFolderId, setNewBmFolderId] = useState('bar');
  const [importingChrome, setImportingChrome] = useState(false);
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});

  const barRef = useRef<HTMLDivElement | null>(null);
  const htmlImportInputRef = useRef<HTMLInputElement | null>(null);
  const desktopBridge = getOpenBoardDesktopBridge();

  useEffect(() => {
    if (!openFolderId && !managerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenFolderId(null);
        setManagerOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [openFolderId, managerOpen]);

  const barBookmarks = useMemo(
    () => bookmarks.filter((b) => b.folderId === 'bar'),
    [bookmarks]
  );

  const customFolders = useMemo(
    () => bookmarkFolders.filter((f) => f.id !== 'bar'),
    [bookmarkFolders]
  );

  const filteredManagerBookmarks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, searchTerm]);

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of bookmarkFolders) {
      map.set(f.id, f.name);
    }
    return map;
  }, [bookmarkFolders]);

  const handleImportLocalChrome = async () => {
    if (!desktopBridge?.importLocalChromeBookmarks) return;
    setImportingChrome(true);
    try {
      const res = await desktopBridge.importLocalChromeBookmarks();
      if (!res.ok || !res.bookmarks) {
        pushToast({
          title: 'Import Chrome PC gagal',
          description: res.error || 'Bookmarks Chrome lokal tidak ditemukan.',
          variant: 'error',
        });
        return;
      }
      const stats = importBookmarksBatch({
        folders: (res.folders ?? []).map((name) => ({ name })),
        bookmarks: res.bookmarks,
      });
      pushToast({
        title: `Import dari ${res.source || 'Chrome'} selesai`,
        description: `${stats.addedCount} bookmark baru & ${stats.foldersCreated} folder ditambahkan (${stats.skippedCount} sudah ada).`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal membaca Bookmarks Chrome lokal',
        variant: 'error',
      });
    } finally {
      setImportingChrome(false);
    }
  };

  const handleImportHtmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const html = await file.text();
      const parsed = parseChromeBookmarksHtml(html);
      if (parsed.bookmarks.length === 0) {
        pushToast({
          title: 'Tidak ditemukan bookmark valid di file HTML tersebut',
          variant: 'error',
        });
        return;
      }
      const stats = importBookmarksBatch({
        folders: parsed.folders.map((name) => ({ name })),
        bookmarks: parsed.bookmarks,
      });
      pushToast({
        title: 'Import bookmarks.html berhasil',
        description: `${stats.addedCount} bookmark baru & ${stats.foldersCreated} folder ditambahkan.`,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal membaca file bookmarks.html',
        variant: 'error',
      });
    }
  };

  const handleExportHtml = () => {
    const html = exportChromeBookmarksHtml(bookmarkFolders, bookmarks);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'openboard-bookmarks.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    pushToast({
      title: 'Bookmarks diekspor ke openboard-bookmarks.html',
      variant: 'success',
    });
  };

  const handleAddFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const created = addFolder(newFolderInput);
    if (!created) return;
    setNewFolderInput('');
    setNewBmFolderId(created.id);
    pushToast({
      title: `Folder "${created.name}" dibuat`,
      variant: 'success',
    });
  };

  const handleAddManualBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const added = addBookmark({
      title: newBmTitle,
      url: newBmUrl,
      folderId: newBmFolderId,
    });
    if (!added) {
      pushToast({
        title: 'Masukkan URL yang valid (mis. figma.com)',
        variant: 'error',
      });
      return;
    }
    setNewBmTitle('');
    setNewBmUrl('');
    pushToast({
      title: `Bookmark "${added.title}" disimpan`,
      variant: 'success',
    });
  };

  const renderFavicon = (id: string, url: string, faviconUrl?: string) => {
    const src = faviconUrl ?? getFaviconUrl(url);
    if (!src || brokenIcons[id]) {
      return <Globe className="h-3 w-3 shrink-0 text-sky-400" />;
    }
    return (
      <img
        src={src}
        alt=""
        className="h-3.5 w-3.5 shrink-0 rounded-[3px] object-contain"
        onError={() => setBrokenIcons((prev) => ({ ...prev, [id]: true }))}
      />
    );
  };

  return (
    <div
      ref={barRef}
      data-testid="global-bookmarks-bar"
      className="relative flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-200/80 bg-slate-50/95 px-2 py-1 dark:border-slate-800 dark:bg-slate-900/95"
    >
      {/* Left: Bookmarks Bar Pills + Folder Dropdowns */}
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
        {barBookmarks.map((bm) => (
          <button
            key={bm.id}
            type="button"
            onClick={() => {
              setOpenFolderId(null);
              onNavigate(bm.url);
            }}
            title={`${bm.title} — ${bm.url}`}
            className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 transition hover:bg-slate-200/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {renderFavicon(bm.id, bm.url, bm.faviconUrl)}
            <span className="max-w-[92px] truncate">{bm.title}</span>
          </button>
        ))}

        {barBookmarks.length > 0 && customFolders.length > 0 && (
          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-slate-300 dark:bg-slate-700" />
        )}

        {customFolders.map((folder) => {
          const items = bookmarks.filter((b) => b.folderId === folder.id);
          const isOpen = openFolderId === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              data-testid={`bookmark-folder-btn-${folder.id}`}
              onClick={() => {
                setManagerOpen(false);
                setOpenFolderId(isOpen ? null : folder.id);
              }}
              className={`flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold transition ${
                isOpen
                  ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300'
                  : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
              title={`Folder ${folder.name} (${items.length} bookmark)`}
            >
              <Folder className="h-3 w-3 shrink-0 text-amber-500 dark:text-amber-400" />
              <span className="max-w-[84px] truncate">{folder.name}</span>
              <ChevronDown className="h-2.5 w-2.5 opacity-60" />
            </button>
          );
        })}
      </div>

      {/* Right: Bookmark Manager & Import Trigger */}
      <button
        type="button"
        data-testid="open-bookmark-manager-btn"
        onClick={() => {
          setOpenFolderId(null);
          setManagerOpen((v) => !v);
          if (!managerOpen && currentUrl && !isNewTabUrl(currentUrl)) {
            setNewBmUrl(currentUrl);
            setNewBmTitle(currentTitle || '');
          }
        }}
        className={`flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
          managerOpen
            ? 'bg-sky-600 text-white'
            : 'text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
        }`}
        title="Kelola Bookmarks Global & Import dari Chrome"
      >
        <Bookmark className="h-3 w-3" />
        <span>Kelola</span>
      </button>

      {/* Active Folder Dropdown Popover */}
      {openFolderId && (
        <div
          data-testid="bookmark-folder-dropdown"
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-full left-2 z-50 mt-1 w-64 rounded-xl border border-slate-700/90 bg-slate-950/98 p-2 text-slate-100 shadow-2xl shadow-black/70 backdrop-blur-xl"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-800 pb-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
              <Folder className="h-3.5 w-3.5" />
              <span>{folderNameMap.get(openFolderId) ?? 'Folder'}</span>
            </div>
            <button
              type="button"
              onClick={() => setOpenFolderId(null)}
              className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            {bookmarks
              .filter((b) => b.folderId === openFolderId)
              .map((bm) => (
                <div
                  key={bm.id}
                  className="group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 hover:bg-white/10"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpenFolderId(null);
                      onNavigate(bm.url);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title={bm.url}
                  >
                    {renderFavicon(bm.id, bm.url, bm.faviconUrl)}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium text-white">
                        {bm.title}
                      </div>
                      <div className="truncate text-[9.5px] text-slate-400">
                        {bm.url.replace(/^https?:\/\//i, '')}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBookmark(bm.id)}
                    className="hidden rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 group-hover:flex"
                    title="Hapus bookmark"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            {bookmarks.filter((b) => b.folderId === openFolderId).length === 0 && (
              <p className="py-3 text-center text-[10.5px] text-slate-400">
                Folder masih kosong. Klik bintang (★) di omnibox untuk menyimpan ke folder ini.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Global Bookmark Manager & Chrome Import Popover */}
      {managerOpen && (
        <div
          data-testid="bookmark-manager-popover"
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-full right-2 z-50 mt-1 flex w-[350px] max-w-[92vw] flex-col rounded-2xl border border-slate-700/90 bg-slate-950/98 p-3 text-slate-100 shadow-2xl shadow-black/75 backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h4 className="text-[12px] font-bold text-white">
                Global Bookmarks ({bookmarks.length})
              </h4>
              <p className="text-[10px] text-slate-400">
                Tersinkron otomatis di semua board &amp; jendela browser
              </p>
            </div>
            <button
              type="button"
              onClick={() => setManagerOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Chrome / HTML Import & Export Row */}
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            {desktopBridge?.importLocalChromeBookmarks && (
              <button
                type="button"
                data-testid="import-local-chrome-bookmarks-btn"
                disabled={importingChrome}
                onClick={handleImportLocalChrome}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[10.5px] font-bold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                title="Baca Bookmarks dari Google Chrome / Edge / Brave di PC ini"
              >
                <HardDriveDownload className="h-3.5 w-3.5" />
                <span>
                  {importingChrome ? 'Mengimpor...' : 'Import Chrome PC'}
                </span>
              </button>
            )}

            <input
              ref={htmlImportInputRef}
              type="file"
              accept=".html,.htm"
              onChange={handleImportHtmlFile}
              className="hidden"
              data-testid="import-bookmarks-html-input"
            />
            <button
              type="button"
              data-testid="import-bookmarks-html-btn"
              onClick={() => htmlImportInputRef.current?.click()}
              className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[10.5px] font-semibold text-white hover:bg-white/15"
              title="Import file bookmarks.html hasil export Chrome/Edge/Firefox"
            >
              <Upload className="h-3 w-3" />
              <span>Import HTML</span>
            </button>

            <button
              type="button"
              onClick={handleExportHtml}
              className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 text-[10.5px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
              title="Export semua bookmark ke file HTML standar Chrome"
            >
              <Download className="h-3 w-3" />
            </button>
          </div>

          {/* Add Folder + Add Bookmark */}
          <form onSubmit={handleAddFolder} className="mb-2 flex items-center gap-1.5">
            <input
              type="text"
              data-testid="new-bookmark-folder-input"
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              placeholder="Buat folder baru (mis. Inspirasi 3D)..."
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-white outline-none focus:border-sky-400 select-text"
            />
            <button
              type="submit"
              data-testid="create-bookmark-folder-btn"
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[10.5px] font-semibold text-amber-300 hover:bg-slate-700"
            >
              <FolderPlus className="h-3 w-3" />
              <span>Folder</span>
            </button>
          </form>

          <form
            onSubmit={handleAddManualBookmark}
            className="mb-2.5 space-y-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-2"
          >
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={newBmTitle}
                onChange={(e) => setNewBmTitle(e.target.value)}
                placeholder="Nama situs"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10.5px] text-white outline-none focus:border-sky-400 select-text"
              />
              <select
                value={newBmFolderId}
                onChange={(e) => setNewBmFolderId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10.5px] text-white outline-none focus:border-sky-400"
              >
                {bookmarkFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newBmUrl}
                onChange={(e) => setNewBmUrl(e.target.value)}
                placeholder="https://..."
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10.5px] text-white outline-none focus:border-sky-400 select-text"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-sky-500"
              >
                <Plus className="h-3 w-3" />
                <span>Simpan</span>
              </button>
            </div>
          </form>

          {/* Search Bookmarks */}
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari bookmark..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1 pr-2.5 pl-7 text-[11px] text-white outline-none focus:border-sky-400 select-text"
            />
          </div>

          {/* Folders Chip Strip (with delete for custom folders) */}
          {customFolders.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {customFolders.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[9.5px] text-slate-300"
                >
                  <Folder className="h-2.5 w-2.5 text-amber-400" />
                  <span>{f.name}</span>
                  <button
                    type="button"
                    onClick={() => removeFolder(f.id)}
                    title={`Hapus folder ${f.name} (isinya dipindah ke Bookmarks Bar)`}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Bookmark List */}
          <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
            {filteredManagerBookmarks.map((bm) => (
              <div
                key={bm.id}
                className="group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 hover:bg-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    setManagerOpen(false);
                    onNavigate(bm.url);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  {renderFavicon(bm.id, bm.url, bm.faviconUrl)}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-white">
                      {bm.title}
                    </div>
                    <div className="flex items-center gap-1.5 text-[9.5px] text-slate-400">
                      <span className="rounded bg-white/10 px-1 text-[8.5px] text-amber-200">
                        {folderNameMap.get(bm.folderId) ?? 'Bar'}
                      </span>
                      <span className="truncate">
                        {bm.url.replace(/^https?:\/\//i, '')}
                      </span>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => removeBookmark(bm.id)}
                  className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                  title="Hapus bookmark"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            {filteredManagerBookmarks.length === 0 && (
              <p className="py-4 text-center text-[10.5px] text-slate-400">
                Tidak ada bookmark yang cocok.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
