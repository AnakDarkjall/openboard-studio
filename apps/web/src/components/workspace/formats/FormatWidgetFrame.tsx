import {
  worldToScreen,
  type BrowserDockSide,
  type InteractiveFormatObject,
  type ViewportState,
} from '@openboard/shared';
import { GripHorizontal, Lock, Trash2 } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../../store/boardDocumentStore';

interface FormatWidgetFrameProps {
  object: InteractiveFormatObject;
  viewport: ViewportState;
  isSelected: boolean;
  canEdit: boolean;
  interactive: boolean;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
  accentColor?: string;
  minWidth?: number;
  minHeight?: number;
  /** When set, pins this widget to the viewport edge at crisp 100% scale independent of canvas zoom */
  dockSide?: BrowserDockSide | null;
  dockWidth?: number;
  onDockWidthChange?: (nextWidth: number, commit: boolean) => void;
  children: React.ReactNode;
}

export const FormatWidgetFrame: React.FC<FormatWidgetFrameProps> = ({
  object,
  viewport,
  isSelected,
  canEdit,
  interactive,
  icon,
  badge,
  headerActions,
  accentColor = '#4f46e5',
  minWidth = 300,
  minHeight = 240,
  dockSide = null,
  dockWidth = 480,
  onDockWidthChange,
  children,
}) => {
  const selectObject = useBoardDocumentStore((s) => s.selectObject);
  const updateObject = useBoardDocumentStore((s) => s.updateObject);
  const moveObjectsBy = useBoardDocumentStore((s) => s.moveObjectsBy);
  const deleteObjects = useBoardDocumentStore((s) => s.deleteObjects);
  const setLiveDragPositions = useBoardDocumentStore((s) => s.setLiveDragPositions);
  const livePos = useBoardDocumentStore((s) => s.liveDragPositions[object.id]);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(object.title);
  const [isInteracting, setIsInteracting] = useState(false);
  const dragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startWorldX: number;
    startWorldY: number;
  } | null>(null);
  const resizeRef = useRef<{
    startClientX: number;
    startClientY: number;
    startW: number;
    startH: number;
  } | null>(null);
  const dockResizeRef = useRef<{
    startClientX: number;
    startWidth: number;
  } | null>(null);

  const isDocked = dockSide === 'left' || dockSide === 'right';
  const clampedDockWidth = Math.max(340, Math.min(960, Math.round(dockWidth)));
  const worldX = livePos?.x ?? object.x;
  const worldY = livePos?.y ?? object.y;
  const screen = worldToScreen({ x: worldX, y: worldY }, viewport);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !interactive) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;

    e.stopPropagation();
    selectObject(object.id, e.shiftKey || e.metaKey || e.ctrlKey);
    if (!canEdit || object.locked || isDocked) return;

    const captureTarget = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      captureTarget.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    setIsInteracting(true);
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: object.x,
      startWorldY: object.y,
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      try {
        if (captureTarget.hasPointerCapture(pointerId)) {
          captureTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      setIsInteracting(false);
    };

    const onMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const dx = (ev.clientX - st.startClientX) / viewport.scale;
      const dy = (ev.clientY - st.startClientY) / viewport.scale;
      setLiveDragPositions({
        [object.id]: { x: st.startWorldX + dx, y: st.startWorldY + dy },
      });
    };

    const onCancel = () => {
      cleanup();
      dragRef.current = null;
      setLiveDragPositions({});
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      const st = dragRef.current;
      dragRef.current = null;
      setLiveDragPositions({});
      if (!st) return;
      const dx = Math.round((ev.clientX - st.startClientX) / viewport.scale);
      const dy = Math.round((ev.clientY - st.startClientY) / viewport.scale);
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        moveObjectsBy([object.id], dx, dy, { recordHistory: true });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !canEdit || object.locked) return;
    e.stopPropagation();
    e.preventDefault();

    const captureTarget = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      captureTarget.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic events
    }

    setIsInteracting(true);
    resizeRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startW: object.width,
      startH: object.height,
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      try {
        if (captureTarget.hasPointerCapture(pointerId)) {
          captureTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      setIsInteracting(false);
    };

    const onMove = (ev: PointerEvent) => {
      const st = resizeRef.current;
      if (!st) return;
      const nextW = Math.max(
        minWidth,
        Math.round(st.startW + (ev.clientX - st.startClientX) / viewport.scale)
      );
      const nextH = Math.max(
        minHeight,
        Math.round(st.startH + (ev.clientY - st.startClientY) / viewport.scale)
      );
      updateObject(
        object.id,
        { width: nextW, height: nextH },
        { recordHistory: false }
      );
    };

    const onCancel = () => {
      cleanup();
      resizeRef.current = null;
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      const st = resizeRef.current;
      resizeRef.current = null;
      if (!st) return;
      const nextW = Math.max(
        minWidth,
        Math.round(st.startW + (ev.clientX - st.startClientX) / viewport.scale)
      );
      const nextH = Math.max(
        minHeight,
        Math.round(st.startH + (ev.clientY - st.startClientY) / viewport.scale)
      );
      updateObject(
        object.id,
        { width: nextW, height: nextH },
        { recordHistory: true }
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
  };

  const handleDockResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !canEdit || object.locked || !isDocked || !onDockWidthChange) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();

    const captureTarget = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      captureTarget.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic events
    }

    setIsInteracting(true);
    dockResizeRef.current = {
      startClientX: e.clientX,
      startWidth: clampedDockWidth,
    };

    const computeWidth = (clientX: number) => {
      const st = dockResizeRef.current;
      if (!st) return clampedDockWidth;
      const delta =
        dockSide === 'left'
          ? clientX - st.startClientX
          : st.startClientX - clientX;
      return Math.max(340, Math.min(960, Math.round(st.startWidth + delta)));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      try {
        if (captureTarget.hasPointerCapture(pointerId)) {
          captureTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      setIsInteracting(false);
    };

    const onMove = (ev: PointerEvent) => {
      onDockWidthChange(computeWidth(ev.clientX), false);
    };

    const onCancel = () => {
      cleanup();
      dockResizeRef.current = null;
    };

    const onUp = (ev: PointerEvent) => {
      const finalWidth = computeWidth(ev.clientX);
      cleanup();
      dockResizeRef.current = null;
      onDockWidthChange(finalWidth, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
  };

  const commitTitle = () => {
    setEditingTitle(false);
    const cleaned = titleDraft.trim();
    if (cleaned && cleaned !== object.title) {
      updateObject(object.id, { title: cleaned }, { recordHistory: true });
    } else {
      setTitleDraft(object.title);
    }
  };

  const containerStyle: React.CSSProperties = isDocked
    ? {
        position: 'absolute',
        top: 12,
        bottom: 58,
        ...(dockSide === 'left' ? { left: 68 } : { right: 12 }),
        width: clampedDockWidth,
        opacity: object.opacity,
      }
    : {
        position: 'absolute',
        left: screen.x,
        top: screen.y,
        width: object.width,
        height: object.height,
        opacity: object.opacity,
        transformOrigin: 'top left',
        transform: `scale(${viewport.scale})`,
      };

  return (
    <section
      data-testid={`format-widget-${object.type}`}
      data-object-id={object.id}
      data-dock-side={dockSide ?? 'none'}
      aria-label={`${object.type} format: ${object.title}`}
      onMouseDown={(e) => {
        if (!interactive) return;
        e.stopPropagation();
        if (!isSelected) {
          selectObject(object.id, e.shiftKey || e.metaKey || e.ctrlKey);
        }
      }}
      style={containerStyle}
      className={`flex flex-col overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-xl shadow-slate-900/10 transition-shadow dark:bg-slate-900 dark:text-slate-100 dark:shadow-black/40 ${
        interactive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${
        isDocked
          ? 'z-30 border-emerald-500/70 shadow-2xl shadow-slate-950/30 ring-1 ring-emerald-500/25'
          : isSelected
            ? 'z-15 border-indigo-500 ring-2 ring-indigo-500/35'
            : 'z-10 border-slate-200/95 dark:border-slate-700/90'
      }`}
    >
      {/* Top Accent Bar */}
      <div className="h-1 w-full shrink-0" style={{ backgroundColor: accentColor }} />

      {/* Drag & Title Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/80 ${
          canEdit && !object.locked && !isDocked ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="shrink-0" style={{ color: accentColor }}>
            {icon}
          </span>
          {editingTitle && canEdit && !object.locked ? (
            <input
              type="text"
              autoFocus
              aria-label="Edit format title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(object.title);
                  setEditingTitle(false);
                }
              }}
              className="min-w-0 flex-1 rounded-md border border-indigo-400 bg-white px-1.5 py-0.5 text-xs font-bold text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={() => {
                if (canEdit && !object.locked) {
                  setTitleDraft(object.title);
                  setEditingTitle(true);
                }
              }}
              title={canEdit ? 'Double-click to rename' : object.title}
              className="truncate text-left text-xs font-bold text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
            >
              {object.title}
            </button>
          )}
          {badge}
          {object.locked && (
            <Lock className="h-3 w-3 shrink-0 text-amber-500" aria-label="Locked" />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          {canEdit && !object.locked && (
            <button
              type="button"
              aria-label={`Delete ${object.title}`}
              title="Delete format"
              onClick={() => deleteObjects([object.id])}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Interactive Body */}
      <div
        className={`relative min-h-0 flex-1 overflow-auto ${
          isInteracting ? 'pointer-events-none select-none' : ''
        }`}
      >
        {children}
      </div>

      {/* Bottom-Right Resize Handle (canvas mode) OR Vertical Edge Resizer (docked sidebar mode) */}
      {canEdit && !object.locked && interactive && !isDocked && (
        <button
          type="button"
          aria-label={`Resize ${object.title}`}
          title="Drag to resize"
          onPointerDown={handleResizePointerDown}
          className="absolute right-0.5 bottom-0.5 z-20 flex h-4 w-4 cursor-nwse-resize items-end justify-end rounded-br-xl p-0.5 text-slate-400 hover:text-indigo-600"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path
              d="M9 1L1 9M9 5L5 9"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}

      {canEdit && !object.locked && interactive && isDocked && onDockWidthChange && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize docked browser panel"
          title="Seret untuk mengubah lebar panel"
          onPointerDown={handleDockResizePointerDown}
          className={`absolute top-0 bottom-0 z-30 w-1.5 cursor-ew-resize transition-colors hover:bg-emerald-500/50 ${
            dockSide === 'left' ? 'right-0' : 'left-0'
          }`}
        />
      )}
    </section>
  );
};
