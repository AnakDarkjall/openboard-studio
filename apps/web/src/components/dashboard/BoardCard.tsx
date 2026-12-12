import type { BoardMetadata, Folder } from '@openboard/shared';
import {
  Copy,
  ExternalLink,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatRelativeTime } from '../../utils/formatRelativeTime';
import { BoardLivePreview } from './BoardLivePreview';

interface BoardCardProps {
  board: BoardMetadata;
  folders: Folder[];
  viewMode: 'grid' | 'list';
  onOpen: (boardId: string) => void;
  onRename: (boardId: string, title: string) => void;
  onDuplicate: (boardId: string) => void;
  onToggleFavorite: (boardId: string) => void;
  onMoveToFolder: (boardId: string, folderId: string | null) => void;
  onRequestDelete: (board: BoardMetadata) => void;
}

export const BoardCard: React.FC<BoardCardProps> = ({
  board,
  folders,
  viewMode,
  onOpen,
  onRename,
  onDuplicate,
  onToggleFavorite,
  onMoveToFolder,
  onRequestDelete,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [folderSubmenuOpen, setFolderSubmenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(board.title);
  const menuRef = useRef<HTMLDivElement>(null);

  const folder = folders.find((f) => f.id === board.folderId) ?? null;

  useEffect(() => {
    setDraftTitle(board.title);
  }, [board.title]);

  useEffect(() => {
    if (!menuOpen) {
      setFolderSubmenuOpen(false);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const commitRename = () => {
    setIsRenaming(false);
    if (draftTitle.trim() && draftTitle.trim() !== board.title) {
      onRename(board.id, draftTitle.trim());
    } else {
      setDraftTitle(board.title);
    }
  };

  const actionMenu = (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((v) => !v);
        }}
        aria-label={`Board actions for ${board.title}`}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {menuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/50"
        >
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpen(board.id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            Open board
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setIsRenaming(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-400" />
            Rename
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onDuplicate(board.id);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5 text-slate-400" />
            Duplicate
          </button>

          <button
            type="button"
            onClick={() => setFolderSubmenuOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <FolderInput className="h-3.5 w-3.5 text-slate-400" />
              Move to folder
            </span>
            <span className="text-[10px] text-slate-400">
              {folderSubmenuOpen ? '▾' : '▸'}
            </span>
          </button>

          {folderSubmenuOpen && (
            <div className="my-1 ml-2 space-y-0.5 border-l border-slate-200 pl-2 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  onMoveToFolder(board.id, null);
                  setMenuOpen(false);
                }}
                className={`block w-full rounded-md px-2 py-1 text-left text-[11px] ${
                  board.folderId === null
                    ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                No folder (Root)
              </button>
              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onMoveToFolder(board.id, f.id);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] ${
                    board.folderId === f.id
                      ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: f.color }}
                  />
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>
          )}

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onRequestDelete(board);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete board
          </button>
        </div>
      )}
    </div>
  );

  if (viewMode === 'list') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => !isRenaming && onOpen(board.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isRenaming) {
            onOpen(board.id);
          }
        }}
        className="group flex items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white px-4 py-3 transition-all hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
            <BoardLivePreview board={board} compact />
          </div>
          <div className="min-w-0 flex-1">
            {isRenaming ? (
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setDraftTitle(board.title);
                    setIsRenaming(false);
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                autoFocus
                className="w-full max-w-sm rounded-md border border-indigo-500 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            ) : (
              <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400">
                {board.title}
              </p>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {folder && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: folder.color }}
                  />
                  {folder.name}
                </span>
              )}
              <span>Updated {formatRelativeTime(board.updatedAt)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden -space-x-1.5 sm:flex">
            {board.collaborators.map((user) => (
              <span
                key={user.id}
                title={`${user.name} (${user.role})`}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white dark:ring-slate-900"
                style={{ backgroundColor: user.color }}
              >
                {user.initials}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(board.id);
            }}
            aria-label={board.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
              board.isFavorite
                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            <Star className={`h-4 w-4 ${board.isFavorite ? 'fill-amber-400' : ''}`} />
          </button>
          {actionMenu}
        </div>
      </div>
    );
  }

  return (
    <article
      className={`group relative flex flex-col overflow-visible rounded-2xl border border-slate-200/90 bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg hover:shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50 dark:hover:shadow-black/30 ${
        menuOpen ? 'z-40' : 'z-0'
      }`}
    >
      <div className="relative h-44 w-full overflow-hidden rounded-t-2xl border-b border-slate-100 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-950/70">
        <button
          type="button"
          onClick={() => onOpen(board.id)}
          aria-label={`Open board ${board.title}`}
          className="block h-full w-full cursor-pointer text-left"
        >
          <BoardLivePreview board={board} />
        </button>

        {/* Favorite Button (sibling to avoid invalid nested interactive button) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(board.id);
          }}
          aria-label={board.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className={`absolute top-2.5 right-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-sm transition-all ${
            board.isFavorite
              ? 'bg-white/95 text-amber-500 shadow-xs dark:bg-slate-900/90'
              : 'bg-white/80 text-slate-400 opacity-0 shadow-xs group-hover:opacity-100 focus-visible:opacity-100 hover:text-amber-500 dark:bg-slate-900/80'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${board.isFavorite ? 'fill-amber-400' : ''}`} />
        </button>

        {/* Folder Badge */}
        {folder && (
          <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-xs dark:bg-slate-900/90 dark:text-slate-200">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: folder.color }}
            />
            {folder.name}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {isRenaming ? (
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setDraftTitle(board.title);
                    setIsRenaming(false);
                  }
                }}
                autoFocus
                className="w-full rounded-md border border-indigo-500 bg-white px-2 py-0.5 text-sm font-semibold text-slate-900 outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            ) : (
              <button
                type="button"
                onClick={() => onOpen(board.id)}
                className="block w-full truncate text-left text-sm font-semibold text-slate-900 transition-colors hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
              >
                {board.title}
              </button>
            )}
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
              {board.description || 'Infinite whiteboard canvas'}
            </p>
          </div>
          {actionMenu}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
          <span className="text-[11px] text-slate-400">
            Edited {formatRelativeTime(board.updatedAt)}
          </span>
          <div className="flex items-center gap-1.5">
            {board.collaborators.map((user) => (
              <span
                key={user.id}
                title={`${user.name} (${user.role})`}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold text-white"
                style={{ backgroundColor: user.color }}
              >
                {user.initials}
              </span>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
};
