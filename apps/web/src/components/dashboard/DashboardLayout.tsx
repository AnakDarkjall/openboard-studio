import type { BoardMetadata, BoardSort, TemplateId } from '@openboard/shared';
import {
  LayoutGrid,
  List,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import {
  CURRENT_USER,
  getFilteredBoards,
  useDashboardStore,
} from '../../store/dashboardStore';
import { duplicateStoredBoardDocument } from '../../store/boardDocumentStore';
import { useToastStore } from '../../store/toastStore';
import { parseImportedBoardJson } from '../../utils/exportImport';
import { ProfileModal } from '../auth/ProfileModal';
import { ThemeToggle } from '../common/ThemeToggle';
import { BoardCard } from './BoardCard';
import { CreateBoardModal } from './CreateBoardModal';
import { DashboardSidebar } from './DashboardSidebar';
import { TemplateGallery } from './TemplateGallery';

export const DashboardLayout: React.FC = () => {
  const store = useDashboardStore();
  const authUser = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const pushToast = useToastStore((s) => s.pushToast);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [boardToDelete, setBoardToDelete] = useState<BoardMetadata | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const filteredBoards = getFilteredBoards(store);
  const workspaceFolders = store.folders.filter(
    (f) => f.workspaceId === store.activeWorkspaceId
  );
  const activeFolder = workspaceFolders.find((f) => f.id === store.activeFolderId);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const headingTitle = activeFolder
    ? activeFolder.name
    : store.activeFilter === 'favorites'
      ? 'Favorite Boards'
      : store.activeFilter === 'recent'
        ? 'Recent Boards'
        : 'All Boards';

  const handleTemplateSelect = (templateId: TemplateId) => {
    const board = store.createBoard({
      templateId,
      openImmediately: true,
    });
    pushToast({
      title: `Created "${board.title}"`,
      description: 'Opened on the infinite canvas.',
      variant: 'success',
    });
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedBoardJson(text);
      const board = store.createBoard({
        title: parsed.title || file.name.replace(/\.openboard\.json$|\.json$/i, ''),
        description: parsed.description || 'Imported from JSON backup',
        templateId: 'blank',
        initialObjects: parsed.objects,
        openImmediately: true,
      });
      pushToast({
        title: `Imported "${board.title}"`,
        description: `Loaded ${Object.keys(parsed.objects).length} objects.`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : 'Invalid JSON file',
        variant: 'error',
      });
    }
  };

  const handleConfirmDelete = () => {
    if (!boardToDelete) {
      return;
    }
    const deletedTitle = boardToDelete.title;
    store.deleteBoard(boardToDelete.id);
    setBoardToDelete(null);
    pushToast({
      title: `Deleted "${deletedTitle}"`,
      variant: 'info',
    });
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <DashboardSidebar
        isMobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/90 px-4 backdrop-blur-md lg:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                value={store.searchQuery}
                onChange={(e) => store.setSearchQuery(e.target.value)}
                placeholder="Search boards... (Ctrl+K)"
                aria-label="Search boards"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/90 py-1.5 pr-8 pl-9 text-xs text-slate-800 transition-colors outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800"
              />
              {store.searchQuery && (
                <button
                  type="button"
                  onClick={() => store.setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Import OpenBoard JSON file as a new board"
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJsonFile}
              aria-label="Import JSON board file"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New board</span>
            </button>

            {/* User Profile Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="User profile"
                style={{
                  backgroundColor: authUser?.accentColor ?? CURRENT_USER.color,
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-indigo-100 transition-transform hover:scale-105 dark:ring-indigo-950"
              >
                {authUser?.initials ?? CURRENT_USER.initials}
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-2.5 py-2 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {authUser?.displayName ?? CURRENT_USER.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {authUser?.email ?? 'Local Workspace Mode'}
                    </p>
                  </div>
                  {authUser ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setProfileModalOpen(true);
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <UserIcon className="h-3.5 w-3.5" />
                        Profile &amp; cursor settings
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setProfileMenuOpen(false);
                          await logout();
                          pushToast({ title: 'Signed out', variant: 'info' });
                        }}
                        className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        store.resetDemoData();
                        setProfileMenuOpen(false);
                        pushToast({
                          title: 'Sample boards restored',
                          variant: 'info',
                        });
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset sample workspace data
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            {/* Modern Workspace Hero Banner */}
            {!store.searchQuery.trim() && (
              <section
                aria-label="Workspace overview"
                className="relative mb-7 overflow-hidden rounded-3xl border border-indigo-200/70 bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-5 text-white shadow-lg shadow-indigo-500/15 sm:p-6 dark:border-indigo-500/30 dark:from-indigo-950 dark:via-slate-900 dark:to-violet-950"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-white/15 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-cyan-300/20 blur-3xl"
                />
                <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-xs">
                      <Sparkles className="h-3.5 w-3.5 text-amber-200" />
                      <span>
                        {store.workspaces.find((w) => w.id === store.activeWorkspaceId)
                          ?.name ?? 'OpenBoard Studio'}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                      Visualisasikan ide, diagram &amp; sketsa tanpa batas
                    </h2>
                    <p className="max-w-xl text-xs leading-relaxed text-indigo-100/90 sm:text-sm">
                      Mulai dari kanvas kosong, blueprint siap pakai, atau buka kembali board proyekmu dengan pratinjau langsung di bawah.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 backdrop-blur-xs">
                      <div>
                        <p className="font-mono-num text-base font-bold leading-none">
                          {store.boards.filter((b) => b.workspaceId === store.activeWorkspaceId).length}
                        </p>
                        <p className="mt-1 text-[10px] text-indigo-100/80">Boards</p>
                      </div>
                      <div className="h-6 w-px bg-white/20" />
                      <div>
                        <p className="font-mono-num text-base font-bold leading-none">
                          {
                            store.boards.filter(
                              (b) =>
                                b.workspaceId === store.activeWorkspaceId &&
                                b.isFavorite
                            ).length
                          }
                        </p>
                        <p className="mt-1 text-[10px] text-indigo-100/80">Favorites</p>
                      </div>
                      <div className="h-6 w-px bg-white/20" />
                      <div>
                        <p className="font-mono-num text-base font-bold leading-none">
                          {workspaceFolders.length}
                        </p>
                        <p className="mt-1 text-[10px] text-indigo-100/80">Folders</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleTemplateSelect('blank')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-indigo-700 shadow-md transition-transform hover:-translate-y-0.5 hover:bg-indigo-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Kanvas Baru
                    </button>
                  </div>
                </div>
              </section>
            )}

            <TemplateGallery onSelectTemplate={handleTemplateSelect} />

            {/* Boards Section Header */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {headingTitle}
                </h1>
                <span className="font-mono-num rounded-full bg-slate-200/75 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {filteredBoards.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Sort boards"
                  value={store.sortBy}
                  onChange={(e) => store.setSortBy(e.target.value as BoardSort)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="updatedDesc">Last modified</option>
                  <option value="openedDesc">Last opened</option>
                  <option value="titleAsc">Title (A–Z)</option>
                  <option value="createdDesc">Newest created</option>
                </select>

                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => store.setViewMode('grid')}
                    aria-label="Grid view"
                    className={`rounded-md p-1.5 transition-colors ${
                      store.viewMode === 'grid'
                        ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setViewMode('list')}
                    aria-label="List view"
                    className={`rounded-md p-1.5 transition-colors ${
                      store.viewMode === 'list'
                        ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Boards Grid / List / Empty State */}
            {filteredBoards.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900/50">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {store.searchQuery
                    ? `No boards match "${store.searchQuery}"`
                    : store.activeFilter === 'favorites'
                      ? 'No favorite boards yet'
                      : 'This folder has no boards yet'}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  {store.searchQuery
                    ? 'Try adjusting your search keywords or clear the filter.'
                    : 'Create a fresh infinite-canvas board or pick a starter blueprint above.'}
                </p>
                <div className="mt-4 flex items-center gap-2">
                  {store.searchQuery && (
                    <button
                      type="button"
                      onClick={() => store.setSearchQuery('')}
                      className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Clear search
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New board
                  </button>
                </div>
              </div>
            ) : store.viewMode === 'list' ? (
              <div className="space-y-2.5">
                {filteredBoards.map((board) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    folders={workspaceFolders}
                    viewMode="list"
                    onOpen={store.openBoard}
                    onRename={(id, title) => {
                      store.renameBoard(id, title);
                      pushToast({ title: `Renamed to "${title}"`, variant: 'success' });
                    }}
                    onDuplicate={(id) => {
                      const copy = store.duplicateBoard(id);
                      if (copy) {
                        duplicateStoredBoardDocument(id, copy.id);
                        pushToast({
                          title: `Duplicated as "${copy.title}"`,
                          variant: 'success',
                        });
                      }
                    }}
                    onToggleFavorite={store.toggleFavorite}
                    onMoveToFolder={(id, folderId) => {
                      store.moveBoardToFolder(id, folderId);
                      pushToast({ title: 'Board moved', variant: 'info' });
                    }}
                    onRequestDelete={setBoardToDelete}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredBoards.map((board) => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    folders={workspaceFolders}
                    viewMode="grid"
                    onOpen={store.openBoard}
                    onRename={(id, title) => {
                      store.renameBoard(id, title);
                      pushToast({ title: `Renamed to "${title}"`, variant: 'success' });
                    }}
                    onDuplicate={(id) => {
                      const copy = store.duplicateBoard(id);
                      if (copy) {
                        duplicateStoredBoardDocument(id, copy.id);
                        pushToast({
                          title: `Duplicated as "${copy.title}"`,
                          variant: 'success',
                        });
                      }
                    }}
                    onToggleFavorite={store.toggleFavorite}
                    onMoveToFolder={(id, folderId) => {
                      store.moveBoardToFolder(id, folderId);
                      pushToast({ title: 'Board moved', variant: 'info' });
                    }}
                    onRequestDelete={setBoardToDelete}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Create Board Modal */}
      <CreateBoardModal
        isOpen={createModalOpen}
        folders={workspaceFolders}
        defaultFolderId={store.activeFolderId}
        onClose={() => setCreateModalOpen(false)}
        onCreate={(payload) => {
          const board = store.createBoard({
            ...payload,
            openImmediately: true,
          });
          pushToast({
            title: `Created "${board.title}"`,
            variant: 'success',
          });
        }}
      />

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
      />

      {/* Delete Confirmation Modal */}
      {boardToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-board-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setBoardToDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="delete-board-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Delete "{boardToDelete.title}"?
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
              This permanently removes the board from your local workspace. This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBoardToDelete(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Delete board
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
