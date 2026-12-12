import { getObjectBounds } from '@openboard/shared';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import {
  getSearchableTextForObject,
  useWorkshopStore,
} from '../../store/workshopStore';

export const BoardSearchBar: React.FC = () => {
  const isSearchOpen = useWorkshopStore((s) => s.isSearchOpen);
  const searchQuery = useWorkshopStore((s) => s.searchQuery);
  const activeMatchIndex = useWorkshopStore((s) => s.activeMatchIndex);
  const closeSearch = useWorkshopStore((s) => s.closeSearch);
  const setSearchQuery = useWorkshopStore((s) => s.setSearchQuery);
  const setActiveMatchIndex = useWorkshopStore((s) => s.setActiveMatchIndex);

  const objects = useBoardDocumentStore((s) => s.objects);
  const setSelection = useBoardDocumentStore((s) => s.setSelection);
  const centerOnWorldPoint = useCanvasStore((s) => s.centerOnWorldPoint);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSearchOpen) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isSearchOpen]);

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return Object.values(objects)
      .filter((obj) => getSearchableTextForObject(obj).toLowerCase().includes(q))
      .sort((a, b) => a.zIndex - b.zIndex);
  }, [objects, searchQuery]);

  const focusMatch = (index: number) => {
    if (matches.length === 0) return;
    const wrapped = ((index % matches.length) + matches.length) % matches.length;
    setActiveMatchIndex(wrapped);
    const target = matches[wrapped];
    if (!target) return;
    setSelection([target.id]);
    const b = getObjectBounds(target, objects);
    centerOnWorldPoint({
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    });
  };

  useEffect(() => {
    if (!isSearchOpen || matches.length === 0) return;
    const clamped = Math.min(activeMatchIndex, matches.length - 1);
    const target = matches[clamped];
    if (!target) return;
    setSelection([target.id]);
    const b = getObjectBounds(target, objects);
    centerOnWorldPoint({
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  if (!isSearchOpen) return null;

  return (
    <div
      role="search"
      aria-label="Search within board"
      className="pointer-events-auto absolute top-3 left-1/2 z-30 flex w-[340px] max-w-[calc(100vw-120px)] -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
    >
      <Search className="h-4 w-4 shrink-0 text-slate-400" />
      <input
        ref={inputRef}
        type="text"
        aria-label="Search objects on board"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            closeSearch();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            focusMatch(activeMatchIndex + (e.shiftKey ? -1 : 1));
          }
        }}
        placeholder="Find stickies, text, frames..."
        className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
      />
      {searchQuery.trim().length > 0 && (
        <span
          data-testid="board-search-count"
          className="font-mono-num shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          {matches.length > 0
            ? `${Math.min(activeMatchIndex + 1, matches.length)}/${matches.length}`
            : '0/0'}
        </span>
      )}
      <div className="flex items-center gap-0.5 border-l border-slate-200 pl-1 dark:border-slate-700">
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => focusMatch(activeMatchIndex - 1)}
          aria-label="Previous match"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-35 dark:hover:bg-slate-800"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => focusMatch(activeMatchIndex + 1)}
          aria-label="Next match"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-35 dark:hover:bg-slate-800"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={closeSearch}
          aria-label="Close search"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
