import {
  Check,
  ChevronDown,
  Clock,
  Folder as FolderIcon,
  FolderPlus,
  Layers,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { useDashboardStore } from '../../store/dashboardStore';
import { useToastStore } from '../../store/toastStore';
import { Logo } from '../common/Logo';

interface DashboardSidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

const FOLDER_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  isMobileOpen,
  onCloseMobile,
}) => {
  const workspaces = useDashboardStore((s) => s.workspaces);
  const activeWorkspaceId = useDashboardStore((s) => s.activeWorkspaceId);
  const folders = useDashboardStore((s) => s.folders);
  const boards = useDashboardStore((s) => s.boards);
  const activeFilter = useDashboardStore((s) => s.activeFilter);
  const activeFolderId = useDashboardStore((s) => s.activeFolderId);
  const backendStatus = useDashboardStore((s) => s.backendStatus);
  const backendHealth = useDashboardStore((s) => s.backendHealth);

  const setActiveWorkspace = useDashboardStore((s) => s.setActiveWorkspace);
  const setActiveFilter = useDashboardStore((s) => s.setActiveFilter);
  const setActiveFolder = useDashboardStore((s) => s.setActiveFolder);
  const createWorkspace = useDashboardStore((s) => s.createWorkspace);
  const createFolder = useDashboardStore((s) => s.createFolder);
  const deleteFolder = useDashboardStore((s) => s.deleteFolder);
  const pushToast = useToastStore((s) => s.pushToast);

  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]!);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const workspaceFolders = folders.filter((f) => f.workspaceId === activeWorkspaceId);
  const workspaceBoards = boards.filter((b) => b.workspaceId === activeWorkspaceId);
  const favoriteCount = workspaceBoards.filter((b) => b.isFavorite).length;

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) {
      return;
    }
    const created = createWorkspace(newWorkspaceName);
    setNewWorkspaceName('');
    setCreatingWorkspace(false);
    setWsDropdownOpen(false);
    pushToast({
      title: `Workspace "${created.name}" created`,
      variant: 'success',
    });
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      return;
    }
    const folder = createFolder(newFolderName, newFolderColor);
    setNewFolderName('');
    setCreatingFolder(false);
    setActiveFolder(folder.id);
    pushToast({
      title: `Folder "${folder.name}" created`,
      variant: 'success',
    });
  };

  const sidebarContent = (
    <div className="flex h-full w-64 flex-col border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Brand header */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800">
        <Logo />
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Workspace Switcher */}
      <div className="relative px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => setWsDropdownOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-slate-700 dark:hover:bg-slate-800"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-xs"
              style={{ backgroundColor: activeWorkspace?.accentColor ?? '#4f46e5' }}
            >
              {(activeWorkspace?.name ?? 'W').slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeWorkspace?.name ?? 'Workspace'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {workspaceBoards.length} {workspaceBoards.length === 1 ? 'board' : 'boards'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
              wsDropdownOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {wsDropdownOpen && (
          <div className="absolute right-3 left-3 z-30 mt-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/40">
            <p className="px-2 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Workspaces
            </p>
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      setActiveWorkspace(ws.id);
                      setWsDropdownOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ws.accentColor }}
                      />
                      <span className="truncate">{ws.name}</span>
                    </span>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
              {creatingWorkspace ? (
                <form onSubmit={handleCreateWorkspace} className="space-y-1.5 p-1">
                  <input
                    type="text"
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    placeholder="Workspace name..."
                    autoFocus
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingWorkspace(false);
                        setNewWorkspaceName('');
                      }}
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      Create
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreatingWorkspace(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New workspace
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Primary Views */}
      <nav aria-label="Board filters" className="space-y-0.5 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            setActiveFilter('all');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
            activeFilter === 'all' && activeFolderId === null
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Layers className="h-4 w-4" />
            All boards
          </span>
          <span className="font-mono-num text-[11px] text-slate-400">
            {workspaceBoards.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveFilter('recent');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
            activeFilter === 'recent' && activeFolderId === null
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Clock className="h-4 w-4" />
            Recent boards
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveFilter('favorites');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
            activeFilter === 'favorites' && activeFolderId === null
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Star className="h-4 w-4" />
            Favorites
          </span>
          <span className="font-mono-num text-[11px] text-slate-400">
            {favoriteCount}
          </span>
        </button>
      </nav>

      {/* Folders Section */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-slate-100 px-3 pt-3 dark:border-slate-800/80">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Folders
          </span>
          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            title="Create folder"
            aria-label="Create folder"
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>

        {creatingFolder && (
          <form
            onSubmit={handleCreateFolder}
            className="mb-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70"
          >
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name..."
              autoFocus
              className="mb-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="mb-2 flex items-center gap-1.5">
              {FOLDER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewFolderColor(color)}
                  aria-label={`Select folder color ${color}`}
                  className={`h-4 w-4 rounded-full transition-transform ${
                    newFolderColor === color
                      ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-800'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <div className="flex justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }}
                className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 space-y-0.5 overflow-y-auto pb-3">
          {workspaceFolders.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-400">
              No folders in this workspace yet.
            </p>
          ) : (
            workspaceFolders.map((folder) => {
              const count = workspaceBoards.filter((b) => b.folderId === folder.id).length;
              const isSelected = activeFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors ${
                    isSelected
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFolder(folder.id);
                      onCloseMobile();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium"
                  >
                    <FolderIcon
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: folder.color }}
                    />
                    <span className="truncate">{folder.name}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {count}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        deleteFolder(folder.id);
                        pushToast({
                          title: `Folder "${folder.name}" deleted`,
                          description: 'Contained boards were moved to workspace root.',
                          variant: 'info',
                        });
                      }}
                      title={`Delete folder ${folder.name}`}
                      aria-label={`Delete folder ${folder.name}`}
                      className="hidden rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 group-hover:inline-flex dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Persistence Backend Status Badge */}
      <div className="border-t border-slate-200/80 p-3 dark:border-slate-800">
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {backendStatus === 'connected'
                ? 'API Persistence Active'
                : backendStatus === 'checking'
                  ? 'Connecting to API...'
                  : 'Offline Local Mode'}
            </span>
            <span
              className={`inline-flex h-2 w-2 rounded-full ${
                backendStatus === 'connected'
                  ? 'bg-emerald-500'
                  : backendStatus === 'checking'
                    ? 'animate-pulse bg-indigo-500'
                    : 'bg-amber-500'
              }`}
            />
          </div>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
            {backendStatus === 'connected' && backendHealth
              ? `DB: ${backendHealth.database.toUpperCase()} · Storage: ${backendHealth.storage.toUpperCase()}`
              : 'Saving locally until Fastify API is reachable.'}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden shrink-0 lg:block">{sidebarContent}</aside>
      {isMobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
