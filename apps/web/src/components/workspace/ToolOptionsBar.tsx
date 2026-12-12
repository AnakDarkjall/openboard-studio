import type {
  ArrowheadKind,
  BorderLineStyle,
  ConnectorKind,
  ConnectorLineStyle,
  FreehandActiveMode,
  ShapeKind,
  StickyNoteShape,
  StickyNoteStyle,
} from '@openboard/shared';
import {
  ArrowRight,
  ArrowUpRight,
  Brush,
  Circle,
  Code2,
  Diamond,
  Eraser,
  Feather,
  Flame,
  Frame,
  Hexagon,
  Highlighter,
  MessageSquare,
  Minus,
  PenTool,
  Play,
  RectangleHorizontal,
  Sparkles,
  Square,
  Triangle,
  Upload,
  Wand2,
} from 'lucide-react';
import React from 'react';
import { useBoardDocumentStore } from '../../store/boardDocumentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useWorkshopStore } from '../../store/workshopStore';
import {
  FONT_FAMILIES,
  FRAME_FILL_PALETTE,
  FRAME_PRESETS,
  PEN_COLOR_PALETTE,
  SHAPE_FILL_PALETTE,
  STICKY_BADGE_PRESETS,
  STICKY_PALETTE,
  STICKY_SHAPE_PRESETS,
  STICKY_STYLE_OPTIONS,
  STROKE_PALETTE,
} from '../../utils/templateObjects';
import {
  ARROWHEAD_OPTIONS,
  CONNECTOR_LINE_STYLE_OPTIONS,
  CONNECTOR_PATH_OPTIONS,
} from './canvas/ConnectorNode';

interface ToolOptionsBarProps {
  onRequestImageUpload: () => void;
  onOpenConnectorStudio?: () => void;
}

const SHAPE_OPTIONS: { kind: ShapeKind; label: string; icon: React.ReactNode }[] = [
  { kind: 'rectangle', label: 'Rectangle', icon: <Square className="h-3.5 w-3.5" /> },
  {
    kind: 'rounded-rectangle',
    label: 'Rounded',
    icon: <RectangleHorizontal className="h-3.5 w-3.5" />,
  },
  { kind: 'circle', label: 'Circle', icon: <Circle className="h-3.5 w-3.5" /> },
  {
    kind: 'ellipse',
    label: 'Ellipse',
    icon: (
      <span className="inline-block h-2.5 w-4 rounded-full border-[1.75px] border-current" />
    ),
  },
  { kind: 'triangle', label: 'Triangle', icon: <Triangle className="h-3.5 w-3.5" /> },
  { kind: 'diamond', label: 'Diamond', icon: <Diamond className="h-3.5 w-3.5" /> },
  { kind: 'polygon', label: 'Polygon', icon: <Hexagon className="h-3.5 w-3.5" /> },
  { kind: 'line', label: 'Line', icon: <Minus className="h-3.5 w-3.5 -rotate-45" /> },
  { kind: 'arrow', label: 'Arrow', icon: <ArrowRight className="h-3.5 w-3.5" /> },
];

export const ToolOptionsBar: React.FC<ToolOptionsBarProps> = ({
  onRequestImageUpload,
  onOpenConnectorStudio,
}) => {
  const activeTool = useCanvasStore((s) => s.activeTool);
  const showPropertiesPanel = useCanvasStore((s) => s.settings.showPropertiesPanel);
  const defaults = useBoardDocumentStore((s) => s.toolDefaults);
  const updateDefaults = useBoardDocumentStore((s) => s.updateToolDefaults);
  const activeDrawer = useWorkshopStore((s) => s.activeDrawer);
  const openDrawer = useWorkshopStore((s) => s.openDrawer);

  if (activeTool === 'select' || activeTool === 'hand') {
    return null;
  }

  const leftBound = activeDrawer !== 'none' ? 'left-[384px]' : 'left-[64px]';
  const rightBound = showPropertiesPanel ? 'right-[292px]' : 'right-4';
  const wrapperPositionClass = `pointer-events-none absolute top-3 ${rightBound} ${leftBound} z-20 flex justify-center transition-[left,right] duration-150`;

  return (
    <div className={wrapperPositionClass}>
      <div
        aria-label="Active tool options"
        className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-lg shadow-slate-900/10 backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/40"
      >
      {activeTool === 'frame' && (
        <>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Frame className="h-3.5 w-3.5 text-indigo-500" />
            Frame
          </span>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {FRAME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateDefaults({ framePreset: preset.id })}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  defaults.framePreset === preset.id
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center gap-1">
            {FRAME_FILL_PALETTE.map((swatch) => (
              <button
                key={swatch.name}
                type="button"
                title={swatch.name}
                aria-label={`Frame theme ${swatch.name}`}
                onClick={() =>
                  updateDefaults({
                    frameFill: swatch.fill,
                    frameStroke: swatch.stroke,
                  })
                }
                className={`h-4 w-4 rounded-md border-2 ${
                  defaults.frameFill === swatch.fill
                    ? 'scale-110 ring-2 ring-indigo-500'
                    : 'hover:scale-105'
                }`}
                style={{
                  backgroundColor: swatch.fill,
                  borderColor: swatch.stroke,
                }}
              />
            ))}
          </div>
          <span className="hidden text-[11px] text-slate-400 lg:inline">
            Click or drag on canvas
          </span>
        </>
      )}

      {activeTool === 'comment' && (
        <>
          <MessageSquare className="h-3.5 w-3.5 text-indigo-500" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Click anywhere on the canvas to pin a comment thread
          </span>
          <button
            type="button"
            onClick={() => openDrawer('comments')}
            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            All comments
          </button>
        </>
      )}
      {activeTool === 'sticky' && (
        <>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Sticky Pro
          </span>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center gap-1">
            {STICKY_PALETTE.map((swatch) => (
              <button
                key={swatch.name}
                type="button"
                title={swatch.name}
                aria-label={`Sticky color ${swatch.name}`}
                onClick={() =>
                  updateDefaults({
                    stickyFill: swatch.fill,
                    stickyTextColor: swatch.text,
                  })
                }
                className={`h-4.5 w-4.5 rounded-full border transition-transform ${
                  defaults.stickyFill === swatch.fill
                    ? 'scale-110 border-indigo-600 ring-2 ring-indigo-500/30'
                    : 'border-slate-300 hover:scale-105 dark:border-slate-600'
                }`}
                style={{ backgroundColor: swatch.fill }}
              />
            ))}
          </div>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {STICKY_SHAPE_PRESETS.map((sh) => (
              <button
                key={sh.id}
                type="button"
                data-testid={`sticky-bar-shape-${sh.id}`}
                onClick={() =>
                  updateDefaults({ stickyShape: sh.id as StickyNoteShape })
                }
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                  (defaults.stickyShape ?? 'square') === sh.id
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {sh.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Sticky card style"
            data-testid="sticky-bar-style-select"
            value={defaults.stickyStyle ?? 'classic'}
            onChange={(e) =>
              updateDefaults({ stickyStyle: e.target.value as StickyNoteStyle })
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {STICKY_STYLE_OPTIONS.map((st) => (
              <option key={st.id} value={st.id}>
                Style: {st.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Sticky header badge"
            data-testid="sticky-bar-badge-select"
            value={defaults.stickyHeaderBadge ?? ''}
            onChange={(e) =>
              updateDefaults({ stickyHeaderBadge: e.target.value })
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {STICKY_BADGE_PRESETS.map((b) => (
              <option key={b || 'none'} value={b}>
                {b || 'Tanpa Badge'}
              </option>
            ))}
          </select>
        </>
      )}

      {activeTool === 'text' && (
        <>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Text
          </span>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <select
            aria-label="Default text font"
            value={defaults.textFontFamily}
            onChange={(e) => updateDefaults({ textFontFamily: e.target.value })}
            className="max-w-[148px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {(['Sans', 'Serif', 'Handwriting', 'Display', 'Mono'] as const).map(
              (cat) => (
                <optgroup key={cat} label={cat}>
                  {FONT_FAMILIES.filter((f) => f.category === cat).map((f) => (
                    <option
                      key={f.value}
                      value={f.value}
                      style={{ fontFamily: f.value }}
                    >
                      {f.label}
                    </option>
                  ))}
                </optgroup>
              )
            )}
          </select>
          <select
            aria-label="Default text size"
            value={defaults.textFontSize}
            onChange={(e) => updateDefaults({ textFontSize: Number(e.target.value) })}
            className="font-mono-num rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {[12, 14, 16, 20, 24, 32, 40, 48, 64].map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            {STROKE_PALETTE.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Text color ${c}`}
                onClick={() => updateDefaults({ textColor: c })}
                className={`h-4 w-4 rounded-full border ${
                  defaults.textColor === c
                    ? 'scale-110 ring-2 ring-indigo-500'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <span className="hidden text-[11px] text-slate-400 md:inline">
            Click canvas to add text
          </span>
        </>
      )}

      {activeTool === 'shape' && (
        <>
          <div className="flex items-center gap-0.5">
            {SHAPE_OPTIONS.map((item) => (
              <button
                key={item.kind}
                type="button"
                title={item.label}
                aria-label={`Shape ${item.label}`}
                aria-pressed={defaults.shapeKind === item.kind}
                onClick={() => updateDefaults({ shapeKind: item.kind })}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  defaults.shapeKind === item.kind
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
              </button>
            ))}
          </div>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center gap-1">
            {SHAPE_FILL_PALETTE.slice(0, 6).map((fill) => (
              <button
                key={fill}
                type="button"
                aria-label={`Shape fill ${fill}`}
                onClick={() => updateDefaults({ shapeFill: fill })}
                className={`h-4 w-4 rounded-full border ${
                  defaults.shapeFill === fill
                    ? 'scale-110 ring-2 ring-indigo-500'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: fill === 'transparent' ? '#fff' : fill }}
              />
            ))}
          </div>
          <span className="hidden text-[11px] text-slate-400 lg:inline">
            Click or drag on canvas
          </span>
        </>
      )}

      {activeTool === 'connector' && (
        <>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Connector
          </span>
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {CONNECTOR_PATH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`connector-kind-${opt.id}`}
                onClick={() => updateDefaults({ connectorKind: opt.id as ConnectorKind })}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  defaults.connectorKind === opt.id
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Connector line style"
            data-testid="connector-line-style-select"
            value={defaults.connectorLineStyle ?? 'solid'}
            onChange={(e) =>
              updateDefaults({
                connectorLineStyle: e.target.value as ConnectorLineStyle,
              })
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {CONNECTOR_LINE_STYLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Connector end arrowhead"
            data-testid="connector-end-arrow-select"
            value={defaults.connectorEndArrow}
            onChange={(e) =>
              updateDefaults({
                connectorEndArrow: e.target.value as ArrowheadKind,
                connectorCustomEndSvgPath: undefined,
              })
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {ARROWHEAD_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            title="Aktifkan animasi aliran garis"
            aria-pressed={Boolean(defaults.connectorAnimatedFlow)}
            onClick={() =>
              updateDefaults({
                connectorAnimatedFlow: !defaults.connectorAnimatedFlow,
              })
            }
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
              defaults.connectorAnimatedFlow
                ? 'bg-cyan-500 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Play className="h-3 w-3" />
            Flow
          </button>
          <div className="flex items-center gap-1">
            {STROKE_PALETTE.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Connector color ${c}`}
                onClick={() => updateDefaults({ connectorStroke: c })}
                className={`h-4 w-4 rounded-full border ${
                  defaults.connectorStroke === c
                    ? 'scale-110 ring-2 ring-indigo-500'
                    : 'border-slate-300'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          {onOpenConnectorStudio && (
            <>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                data-testid="open-connector-studio-btn"
                onClick={onOpenConnectorStudio}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Code2 className="h-3.5 w-3.5" />
                Custom / Code
              </button>
            </>
          )}
        </>
      )}

      {activeTool === 'freehand' && (
        <>
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { mode: 'pen', label: 'Pen', icon: PenTool },
                { mode: 'calligraphy', label: 'Calligraphy', icon: Feather },
                { mode: 'highlighter', label: 'Highlighter', icon: Highlighter },
                { mode: 'marker', label: 'Marker', icon: Brush },
                { mode: 'neon', label: 'Neon', icon: Sparkles },
                { mode: 'laser', label: 'Laser', icon: Flame },
                { mode: 'eraser', label: 'Eraser', icon: Eraser },
              ] as {
                mode: FreehandActiveMode;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }[]
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                data-testid={`pen-mode-${mode}`}
                title={
                  mode === 'laser'
                    ? 'Laser Pointer sementara (hilang otomatis dalam 1.3 detik)'
                    : mode === 'calligraphy'
                      ? 'Kuas Kaligrafi variabel lebar (tebal-tipis organik)'
                      : mode === 'neon'
                        ? 'Pena Neon bercahaya (glowing ink)'
                        : label
                }
                onClick={() =>
                  updateDefaults({
                    freehandMode: mode,
                    freehandWidth:
                      mode === 'highlighter'
                        ? 16
                        : mode === 'calligraphy'
                          ? 6
                          : mode === 'marker'
                            ? 8
                            : mode === 'neon'
                              ? 5
                              : mode === 'pen' && defaults.freehandWidth > 12
                                ? 3
                                : defaults.freehandWidth,
                    freehandStroke:
                      mode === 'highlighter' && defaults.freehandStroke === '#0f172a'
                        ? '#facc15'
                        : mode === 'neon' && defaults.freehandStroke === '#0f172a'
                          ? '#06b6d4'
                          : mode === 'laser' && defaults.freehandStroke === '#0f172a'
                            ? '#e11d48'
                            : defaults.freehandStroke,
                  })
                }
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  defaults.freehandMode === mode
                    ? mode === 'laser'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : mode === 'neon'
                        ? 'bg-cyan-500 text-white shadow-xs'
                        : 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {defaults.freehandMode !== 'eraser' && (
            <>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
              <div className="flex items-center gap-1">
                {PEN_COLOR_PALETTE.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Stroke color ${color}`}
                    onClick={() => updateDefaults({ freehandStroke: color })}
                    className={`h-4 w-4 rounded-full border ${
                      defaults.freehandStroke === color
                        ? 'scale-110 ring-2 ring-indigo-500'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <label
                  title="Pilih warna tinta bebas"
                  className="relative inline-flex h-4.5 w-4.5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-cyan-500"
                >
                  <input
                    type="color"
                    aria-label="Custom stroke color"
                    value={defaults.freehandStroke}
                    onChange={(e) => updateDefaults({ freehandStroke: e.target.value })}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
              </div>
              {defaults.freehandMode !== 'laser' && (
                <>
                  <div className="flex items-center gap-0.5">
                    {[2, 3, 5, 8, 12, 20].map((width) => (
                      <button
                        key={width}
                        type="button"
                        aria-label={`Stroke width ${width}px`}
                        onClick={() => updateDefaults({ freehandWidth: width })}
                        className={`font-mono-num rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                          defaults.freehandWidth === width
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                        }`}
                      >
                        {width}
                      </button>
                    ))}
                  </div>
                  <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
                  {/* Pro Pen Toggles: Taper, Arrow Tip, Dashed, Auto-Shape */}
                  <div className="flex items-center gap-1">
                    {defaults.freehandMode === 'pen' && (
                      <button
                        type="button"
                        data-testid="pen-toggle-taper"
                        title="Taper organik (ujung meruncing seperti stylus/fountain pen)"
                        aria-pressed={Boolean(defaults.freehandTapered)}
                        onClick={() =>
                          updateDefaults({ freehandTapered: !defaults.freehandTapered })
                        }
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                          defaults.freehandTapered
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        Taper
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="pen-toggle-arrow"
                      title="Tambahkan ujung panah otomatis di akhir goresan"
                      aria-pressed={Boolean(defaults.freehandEndArrow)}
                      onClick={() =>
                        updateDefaults({ freehandEndArrow: !defaults.freehandEndArrow })
                      }
                      className={`inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        defaults.freehandEndArrow
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <ArrowUpRight className="h-3 w-3" />
                      Arrow
                    </button>
                    <button
                      type="button"
                      data-testid="pen-cycle-dash"
                      title="Ubah pola garis (Solid / Dashed / Dotted)"
                      onClick={() => {
                        const order: BorderLineStyle[] = ['solid', 'dashed', 'dotted'];
                        const cur = defaults.freehandStrokeStyle ?? 'solid';
                        const next = order[(order.indexOf(cur) + 1) % order.length]!;
                        updateDefaults({ freehandStrokeStyle: next });
                      }}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold capitalize transition-colors ${
                        (defaults.freehandStrokeStyle ?? 'solid') !== 'solid'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {defaults.freehandStrokeStyle === 'dashed'
                        ? 'Dashed'
                        : defaults.freehandStrokeStyle === 'dotted'
                          ? 'Dotted'
                          : 'Solid'}
                    </button>
                    <button
                      type="button"
                      data-testid="pen-toggle-autoshape"
                      title="Auto-Shape ✨: Otomatis rapikan lingkaran, kotak, segitiga, atau garis lurus (Shift = penggaris lurus)"
                      aria-pressed={Boolean(defaults.freehandAutoShape)}
                      onClick={() =>
                        updateDefaults({ freehandAutoShape: !defaults.freehandAutoShape })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        defaults.freehandAutoShape
                          ? 'bg-violet-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Wand2 className="h-3 w-3" />
                      Auto-Shape
                    </button>
                  </div>
                  <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
                  <label
                    className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300"
                    title="Stabilizer memperhalus garis dan meredam gerakan mouse yang terlalu cepat/getar • Tahan Shift untuk garis lurus"
                  >
                    <span className="font-medium">Smooth</span>
                    <input
                      type="range"
                      aria-label="Pen smoothness stabilizer"
                      data-testid="pen-smoothing-slider"
                      min={0}
                      max={85}
                      step={5}
                      value={Math.round((defaults.freehandSmoothing ?? 0.6) * 100)}
                      onChange={(e) =>
                        updateDefaults({
                          freehandSmoothing: Number(e.target.value) / 100,
                        })
                      }
                      className="h-1.5 w-16 accent-indigo-600"
                    />
                    <span className="font-mono-num w-7 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {Math.round((defaults.freehandSmoothing ?? 0.6) * 100)}%
                    </span>
                  </label>
                </>
              )}
              {defaults.freehandMode === 'laser' && (
                <span className="text-[11px] font-medium text-rose-500">
                  Jejak laser hilang otomatis — cocok untuk presentasi
                </span>
              )}
            </>
          )}
        </>
      )}

      {activeTool === 'image' && (
        <>
          <button
            type="button"
            onClick={onRequestImageUpload}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload image
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Or drag &amp; drop an image file onto the canvas, or paste with Ctrl+V
          </span>
        </>
      )}
      </div>
    </div>
  );
};
