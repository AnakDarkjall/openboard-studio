import { formatZoomPercent, getObjectsBounds, ZOOM_PRESETS } from '@openboard/shared';
import {
  ChevronDown,
  Grid2x2,
  Image as ImageIcon,
  Keyboard,
  Magnet,
  Map,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { STARTER_WORLD_BOUNDS, useCanvasStore } from '../../store/canvasStore';

interface ZoomControlsProps {
  onOpenShortcuts?: () => void;
  onOpenBackgroundStudio?: () => void;
}

export const ZoomControls: React.FC<ZoomControlsProps> = ({
  onOpenShortcuts,
  onOpenBackgroundStudio,
}) => {
  const scale = useCanvasStore((s) => s.viewport.scale);
  const gridStyle = useCanvasStore((s) => s.settings.gridStyle);
  const customBackground = useCanvasStore((s) => s.settings.customBackground);
  const snapToGrid = useCanvasStore((s) => s.settings.snapToGrid);
  const showMinimap = useCanvasStore((s) => s.settings.showMinimap);
  const hasCustomBg = Boolean(
    customBackground && customBackground.kind !== 'surface'
  );

  const zoomStep = useCanvasStore((s) => s.zoomStep);
  const zoomToPreset = useCanvasStore((s) => s.zoomToPreset);
  const resetZoom = useCanvasStore((s) => s.resetZoom);
  const fitToContent = useCanvasStore((s) => s.fitToContent);
  const cycleGridStyle = useCanvasStore((s) => s.cycleGridStyle);
  const toggleSnapToGrid = useCanvasStore((s) => s.toggleSnapToGrid);
  const toggleMinimap = useCanvasStore((s) => s.toggleMinimap);

  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const handleFitBoard = () => {
    const objs = useBoardDocumentStore.getState().objects;
    const bounds = getObjectsBounds(Object.values(objs), objs) ?? STARTER_WORLD_BOUNDS;
    fitToContent(bounds);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  return (
    <div
      aria-label="Canvas zoom and view controls"
      className="pointer-events-auto absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1 shadow-lg shadow-slate-900/10 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40"
    >
      <button
        type="button"
        onClick={() => zoomStep('out')}
        title="Zoom out (Ctrl+-)"
        aria-label="Zoom out"
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Minus className="h-4 w-4" />
      </button>

      {/* Zoom Preset Dropdown */}
      <div ref={dropdownRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Zoom percentage menu"
          data-testid="zoom-percent-button"
          className="font-mono-num inline-flex h-8 min-w-[68px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <span>{formatZoomPercent(scale)}</span>
          <ChevronDown className="h-3 w-3 text-slate-400" />
        </button>

        {menuOpen && (
          <div className="absolute bottom-11 left-0 z-30 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                handleFitBoard();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Fit to board</span>
              <kbd className="font-mono-num text-[10px] text-slate-400">Shift+1</kbd>
            </button>
            <button
              type="button"
              onClick={() => {
                resetZoom();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Reset to 100%</span>
              <kbd className="font-mono-num text-[10px] text-slate-400">Ctrl+0</kbd>
            </button>
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <div className="grid grid-cols-3 gap-1 p-0.5">
              {ZOOM_PRESETS.filter((p) => p >= 0.1 && p <= 4).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    zoomToPreset(preset);
                    setMenuOpen(false);
                  }}
                  className={`font-mono-num rounded-md py-1 text-[11px] font-medium transition-colors ${
                    Math.abs(scale - preset) < 0.02
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {Math.round(preset * 100)}%
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => zoomStep('in')}
        title="Zoom in (Ctrl++)"
        aria-label="Zoom in"
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Plus className="h-4 w-4" />
      </button>

      <div className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />

      <button
        type="button"
        onClick={handleFitBoard}
        title="Fit canvas to view (Shift+1)"
        aria-label="Fit canvas to view"
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Maximize2 className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={cycleGridStyle}
        title={`Grid: ${gridStyle} (press G to cycle)`}
        aria-label={`Cycle grid style (current: ${gridStyle})`}
        className={`inline-flex h-8 items-center gap-1 rounded-xl px-2 text-[11px] font-medium transition-colors ${
          gridStyle !== 'none'
            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
            : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
        }`}
      >
        <Grid2x2 className="h-3.5 w-3.5" />
        <span className="hidden capitalize sm:inline">{gridStyle}</span>
      </button>

      {onOpenBackgroundStudio && (
        <button
          type="button"
          onClick={onOpenBackgroundStudio}
          data-testid="open-background-studio-btn"
          title="Custom Canvas Background (Upload foto / Tema / Tekstur)"
          aria-label="Open Custom Background Studio"
          className={`relative inline-flex h-8 items-center gap-1 rounded-xl px-2 text-[11px] font-medium transition-colors ${
            hasCustomBg
              ? 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Custom BG</span>
        </button>
      )}

      <button
        type="button"
        onClick={toggleSnapToGrid}
        title={`Snap to grid: ${snapToGrid ? 'On' : 'Off'} (Shift+G)`}
        aria-label="Toggle snap to grid"
        aria-pressed={snapToGrid}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
          snapToGrid
            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
            : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
        }`}
      >
        <Magnet className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={toggleMinimap}
        title="Toggle minimap (M)"
        aria-label="Toggle minimap"
        aria-pressed={showMinimap}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
          showMinimap
            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
            : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
        }`}
      >
        <Map className="h-3.5 w-3.5" />
      </button>

      {onOpenShortcuts && (
        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts help"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
